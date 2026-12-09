from datetime import date, datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, Query

from app.core.clinical_rules import FEVER_THRESHOLD_CELSIUS, REQUIRED_SLOTS
from app.core.exceptions import AppError
from app.core.security import AuthenticatedUser, StaffRole, require_roles
from app.schemas.common import ModuleStatusResponse
from app.schemas.temperatures import (
    PatientTemperatureHistoryOut,
    PendingCheckOut,
    TemperatureCreateRequest,
    TemperatureReadingOut,
)
from app.services.clinical_service import (
    fetch_beds_map,
    fetch_patient_readings,
    fetch_profiles_map,
    format_reading,
    sync_patient_review_eligibility,
)
from app.services.db import get_db_client, handle_db_error
from app.services.recovery import calculate_recovery_progress

router = APIRouter(prefix="/temperatures", tags=["Temperature Readings"])


@router.get("/status", response_model=ModuleStatusResponse)
async def temperatures_module_status(
    current_user: AuthenticatedUser = Depends(
        require_roles(StaffRole.NURSE, StaffRole.DOCTOR, StaffRole.ADMIN)
    ),
) -> ModuleStatusResponse:
    """Role-protected endpoint for temperature monitoring module readiness."""
    return ModuleStatusResponse(
        module="temperatures",
        status="active",
        message="Temperature monitoring & recovery tracking connected to Supabase PostgreSQL.",
        requested_by_role=current_user.role.value,
    )


@router.get("/pending", response_model=list[PendingCheckOut])
async def list_pending_checks(
    reading_date: Optional[date] = Query(default=None),
    assigned_to_me: bool = Query(default=False),
    current_user: AuthenticatedUser = Depends(
        require_roles(StaffRole.NURSE, StaffRole.DOCTOR, StaffRole.ADMIN)
    ),
) -> list[PendingCheckOut]:
    """List pending scheduled temperature checks for active patients on a given day."""
    target_date = (reading_date or datetime.now(timezone.utc).date()).isoformat()
    db = get_db_client()

    try:
        query = (
            db.table("patients")
            .select("id, mrn, full_name, status, bed_id, assigned_nurse_id")
            .neq("status", "discharged")
            .order("full_name")
        )
        if assigned_to_me and current_user.role == StaffRole.NURSE:
            query = query.eq("assigned_nurse_id", current_user.id)
        patients_res = query.execute()
    except Exception as exc:
        raise handle_db_error(exc, "loading active patients for pending checks") from exc

    patients = patients_res.data or []
    if not patients:
        return []

    beds_map = fetch_beds_map(db)
    readings_by_patient = fetch_patient_readings(db, [str(p["id"]) for p in patients])

    pending_items: list[PendingCheckOut] = []
    for p in patients:
        pid = str(p["id"])
        patient_readings = readings_by_patient.get(pid, [])
        today_slots = [
            str(r["reading_slot"])
            for r in patient_readings
            if str(r.get("reading_date") or str(r.get("recorded_at", ""))[:10])
            == target_date
            and r.get("reading_slot") in REQUIRED_SLOTS
        ]
        pending_slots = [s for s in REQUIRED_SLOTS if s not in today_slots]
        if not pending_slots:
            continue

        bed = beds_map.get(str(p["bed_id"])) if p.get("bed_id") else None
        latest = patient_readings[0] if patient_readings else None
        latest_temp = float(latest["temperature_celsius"]) if latest else None

        pending_items.append(
            PendingCheckOut(
                patient_id=pid,
                mrn=p["mrn"],
                full_name=p["full_name"],
                bed_number=bed["bed_number"] if bed else None,
                ward=bed["ward"] if bed else None,
                reading_date=target_date,
                recorded_slots=today_slots,
                pending_slots=pending_slots,
                latest_temperature=latest_temp,
                latest_is_fever=bool(
                    latest_temp is not None and latest_temp >= FEVER_THRESHOLD_CELSIUS
                ),
            )
        )

    return pending_items


@router.get("/patient/{patient_id}", response_model=PatientTemperatureHistoryOut)
async def get_patient_temperature_history(
    patient_id: str,
    _current_user: AuthenticatedUser = Depends(
        require_roles(StaffRole.NURSE, StaffRole.DOCTOR, StaffRole.ADMIN)
    ),
) -> PatientTemperatureHistoryOut:
    """Return temperature history and calculated recovery progress for a patient."""
    db = get_db_client()
    try:
        patient_res = (
            db.table("patients")
            .select("id")
            .eq("id", patient_id)
            .limit(1)
            .execute()
        )
    except Exception as exc:
        raise handle_db_error(exc, "verifying patient existence") from exc

    if not (patient_res.data or []):
        raise AppError("Patient not found.", status_code=404, code="patient_not_found")

    profiles_map = fetch_profiles_map(db)
    readings = fetch_patient_readings(db, [patient_id]).get(patient_id, [])
    formatted = [format_reading(r, profiles_map) for r in readings]
    recovery = calculate_recovery_progress(readings)

    return PatientTemperatureHistoryOut(
        patient_id=patient_id,
        readings=formatted,
        recovery=recovery,
    )


@router.post("", response_model=PatientTemperatureHistoryOut, status_code=201)
async def record_temperature_reading(
    payload: TemperatureCreateRequest,
    current_user: AuthenticatedUser = Depends(
        require_roles(StaffRole.NURSE, StaffRole.DOCTOR, StaffRole.ADMIN)
    ),
) -> PatientTemperatureHistoryOut:
    """Record a scheduled patient temperature in Celsius and update recovery streak."""
    db = get_db_client()
    try:
        patient_res = (
            db.table("patients")
            .select("id, full_name, status, assigned_nurse_id, assigned_doctor_id")
            .eq("id", payload.patient_id)
            .limit(1)
            .execute()
        )
    except Exception as exc:
        raise handle_db_error(exc, "loading patient before temperature entry") from exc

    if not (patient_res.data or []):
        raise AppError("Patient not found.", status_code=404, code="patient_not_found")

    patient = patient_res.data[0]
    if patient["status"] == "discharged":
        raise AppError(
            "Cannot record temperature readings for a discharged patient.",
            status_code=409,
            code="patient_discharged",
        )

    target_date = payload.reading_date or datetime.now(timezone.utc).date()
    target_date_str = target_date.isoformat()

    try:
        duplicate_res = (
            db.table("temperature_readings")
            .select("id")
            .eq("patient_id", payload.patient_id)
            .eq("reading_date", target_date_str)
            .eq("reading_slot", payload.reading_slot.value)
            .limit(1)
            .execute()
        )
    except Exception as exc:
        raise handle_db_error(exc, "checking duplicate scheduled reading") from exc

    if duplicate_res.data:
        raise AppError(
            f"A {payload.reading_slot.value} temperature reading has already been "
            f"recorded for this patient on {target_date_str}.",
            status_code=409,
            code="duplicate_scheduled_reading",
        )

    recorded_at = (
        datetime.combine(target_date, datetime.now(timezone.utc).time(), tzinfo=timezone.utc)
        .isoformat()
    )

    insert_row = {
        "patient_id": payload.patient_id,
        "recorded_by": current_user.id,
        "temperature_celsius": round(payload.temperature_celsius, 2),
        "measurement_site": payload.measurement_site.value,
        "reading_date": target_date_str,
        "reading_slot": payload.reading_slot.value,
        "notes": payload.notes.strip() if payload.notes else None,
        "recorded_at": recorded_at,
    }

    try:
        db.table("temperature_readings").insert(insert_row).execute()
    except Exception as exc:
        raise handle_db_error(exc, "recording temperature reading") from exc

    profiles_map = fetch_profiles_map(db)
    readings = fetch_patient_readings(db, [payload.patient_id]).get(
        payload.patient_id, []
    )
    recovery = sync_patient_review_eligibility(
        db=db,
        patient=patient,
        readings=readings,
        actor_id=current_user.id,
        latest_temp_celsius=payload.temperature_celsius,
    )

    return PatientTemperatureHistoryOut(
        patient_id=payload.patient_id,
        readings=[format_reading(r, profiles_map) for r in readings],
        recovery=recovery,
    )
