from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends

from app.core.exceptions import AppError
from app.core.security import AuthenticatedUser, StaffRole, require_roles
from app.schemas.common import ModuleStatusResponse
from app.schemas.discharge import (
    DischargeApproveRequest,
    DischargeDecisionResponse,
    DischargeRejectRequest,
    EligiblePatientOut,
)
from app.schemas.patients import RecoverySummaryCompact
from app.schemas.temperatures import DischargeReviewSummary
from app.services.clinical_service import (
    fetch_beds_map,
    fetch_patient_readings,
    fetch_profiles_map,
)
from app.services.db import get_db_client, handle_db_error
from app.services.recovery import calculate_recovery_progress

router = APIRouter(prefix="/discharge", tags=["Discharge Management"])


def _load_patient_and_recovery(
    db: Any, patient_id: str
) -> tuple[dict[str, Any], list[dict[str, Any]], dict[str, Any]]:
    try:
        patient_res = (
            db.table("patients")
            .select(
                "id, mrn, full_name, status, bed_id, assigned_nurse_id, assigned_doctor_id"
            )
            .eq("id", patient_id)
            .limit(1)
            .execute()
        )
    except Exception as exc:
        raise handle_db_error(exc, "loading patient for discharge review") from exc

    if not (patient_res.data or []):
        raise AppError("Patient not found.", status_code=404, code="patient_not_found")

    patient = patient_res.data[0]
    if patient["status"] == "discharged":
        raise AppError(
            "Patient has already been discharged.",
            status_code=409,
            code="already_discharged",
        )

    readings = fetch_patient_readings(db, [patient_id]).get(patient_id, [])
    recovery = calculate_recovery_progress(readings)
    if not recovery["eligible_for_review"]:
        raise AppError(
            "Patient is not eligible for discharge review yet (requires 3 consecutive qualifying fever-free days).",
            status_code=409,
            code="not_eligible_for_review",
        )

    return patient, readings, recovery


def _upsert_discharge_review(
    db: Any,
    patient_id: str,
    doctor_id: str,
    new_status: str,
    afebrile_hours: float,
    clinical_notes: str | None,
    reviewed_at: str,
    discharged_at: str | None = None,
) -> dict[str, Any]:
    try:
        existing_res = (
            db.table("discharge_reviews")
            .select("id")
            .eq("patient_id", patient_id)
            .eq("status", "pending")
            .order("created_at", desc=True)
            .limit(1)
            .execute()
        )
    except Exception as exc:
        raise handle_db_error(exc, "checking existing discharge review") from exc

    review_payload: dict[str, Any] = {
        "reviewed_by": doctor_id,
        "status": new_status,
        "afebrile_hours": afebrile_hours,
        "clinical_notes": clinical_notes,
        "reviewed_at": reviewed_at,
        "discharged_at": discharged_at,
    }

    try:
        if existing_res.data:
            review_id = str(existing_res.data[0]["id"])
            updated = (
                db.table("discharge_reviews")
                .update(review_payload)
                .eq("id", review_id)
                .execute()
            )
            return (updated.data or [{"id": review_id, **review_payload}])[0]

        review_payload["patient_id"] = patient_id
        review_payload["initiated_by"] = doctor_id
        created = db.table("discharge_reviews").insert(review_payload).execute()
        return (created.data or [])[0]
    except Exception as exc:
        raise handle_db_error(exc, "saving discharge review decision") from exc


def _send_discharge_notifications(
    db: Any,
    profiles_map: dict[str, dict[str, Any]],
    patient: dict[str, Any],
    notif_type: str,
    title: str,
    message: str,
    notify_admins: bool,
    notify_nurse: bool,
) -> int:
    recipient_ids: set[str] = set()

    if notify_admins:
        for pid, profile in profiles_map.items():
            if profile.get("role") == "admin" and profile.get("is_active", True):
                recipient_ids.add(pid)

    if notify_nurse:
        assigned_nurse = patient.get("assigned_nurse_id")
        if assigned_nurse:
            recipient_ids.add(str(assigned_nurse))
        else:
            for pid, profile in profiles_map.items():
                if profile.get("role") == "nurse" and profile.get("is_active", True):
                    recipient_ids.add(pid)

    if not recipient_ids:
        return 0

    rows = [
        {
            "recipient_id": rid,
            "patient_id": str(patient["id"]),
            "type": notif_type,
            "title": title,
            "message": message,
        }
        for rid in sorted(recipient_ids)
    ]

    try:
        db.table("notifications").insert(rows).execute()
        return len(rows)
    except Exception as exc:
        raise handle_db_error(exc, "creating discharge notifications") from exc


@router.get("/status", response_model=ModuleStatusResponse)
async def discharge_module_status(
    current_user: AuthenticatedUser = Depends(
        require_roles(StaffRole.DOCTOR, StaffRole.ADMIN)
    ),
) -> ModuleStatusResponse:
    """Doctor/Admin endpoint for discharge management module readiness."""
    return ModuleStatusResponse(
        module="discharge",
        status="active",
        message="Doctor discharge approval and rejection workflow active.",
        requested_by_role=current_user.role.value,
    )


@router.get("/eligible", response_model=list[EligiblePatientOut])
async def list_eligible_patients(
    _current_user: AuthenticatedUser = Depends(
        require_roles(StaffRole.DOCTOR, StaffRole.ADMIN)
    ),
) -> list[EligiblePatientOut]:
    """List active patients who completed 3 consecutive qualifying fever-free days."""
    db = get_db_client()
    try:
        patients_res = (
            db.table("patients")
            .select(
                "id, mrn, full_name, date_of_birth, admission_date, status, "
                "bed_id, assigned_nurse_id, assigned_doctor_id, diagnosis"
            )
            .neq("status", "discharged")
            .order("admission_date", desc=True)
            .execute()
        )
    except Exception as exc:
        raise handle_db_error(exc, "listing patients for discharge review") from exc

    raw_patients = patients_res.data or []
    if not raw_patients:
        return []

    beds_map = fetch_beds_map(db)
    profiles_map = fetch_profiles_map(db)
    patient_ids = [str(p["id"]) for p in raw_patients]
    readings_by_patient = fetch_patient_readings(db, patient_ids)

    try:
        reviews_res = (
            db.table("discharge_reviews")
            .select("id, patient_id, status, afebrile_hours, clinical_notes, reviewed_at, created_at")
            .in_("patient_id", patient_ids)
            .order("created_at", desc=True)
            .execute()
        )
    except Exception as exc:
        raise handle_db_error(exc, "loading discharge reviews") from exc

    latest_review_by_patient: dict[str, dict[str, Any]] = {}
    for rev in reviews_res.data or []:
        pid = str(rev["patient_id"])
        if pid not in latest_review_by_patient:
            latest_review_by_patient[pid] = rev

    eligible_list: list[EligiblePatientOut] = []
    for patient in raw_patients:
        pid = str(patient["id"])
        readings = readings_by_patient.get(pid, [])
        recovery = calculate_recovery_progress(readings)
        if not recovery["eligible_for_review"]:
            continue

        rev = latest_review_by_patient.get(pid)
        if patient["status"] == "admitted" and rev and rev.get("status") == "rejected":
            continue

        bed_id = str(patient["bed_id"]) if patient.get("bed_id") else None
        bed = beds_map.get(bed_id) if bed_id else None
        nurse_id = (
            str(patient["assigned_nurse_id"])
            if patient.get("assigned_nurse_id")
            else None
        )
        doctor_id = (
            str(patient["assigned_doctor_id"])
            if patient.get("assigned_doctor_id")
            else None
        )
        latest_temp_row = readings[0] if readings else None

        eligible_list.append(
            EligiblePatientOut(
                id=pid,
                mrn=patient["mrn"],
                full_name=patient["full_name"],
                date_of_birth=str(patient["date_of_birth"]),
                admission_date=str(patient["admission_date"]),
                status=patient["status"],
                bed_id=bed_id,
                bed_number=bed["bed_number"] if bed else None,
                ward=bed["ward"] if bed else None,
                assigned_nurse_id=nurse_id,
                assigned_nurse_name=(
                    profiles_map[nurse_id]["full_name"]
                    if nurse_id and nurse_id in profiles_map
                    else None
                ),
                assigned_doctor_id=doctor_id,
                assigned_doctor_name=(
                    profiles_map[doctor_id]["full_name"]
                    if doctor_id and doctor_id in profiles_map
                    else None
                ),
                diagnosis=patient.get("diagnosis"),
                latest_temperature=(
                    float(latest_temp_row["temperature_celsius"])
                    if latest_temp_row
                    else None
                ),
                latest_temperature_at=(
                    str(latest_temp_row["recorded_at"]) if latest_temp_row else None
                ),
                recovery=RecoverySummaryCompact(
                    streak_days=recovery["streak_days"],
                    progress_days=recovery["progress_days"],
                    required_days=recovery["required_days"],
                    eligible_for_review=recovery["eligible_for_review"],
                    fever_count=recovery["fever_count"],
                ),
                review=DischargeReviewSummary(
                    id=str(rev["id"]) if rev else None,
                    status=rev["status"] if rev else "pending",
                    afebrile_hours=float(
                        rev.get("afebrile_hours") or (recovery["streak_days"] * 24)
                    )
                    if rev
                    else float(recovery["streak_days"] * 24),
                    clinical_notes=rev.get("clinical_notes") if rev else None,
                    reviewed_at=str(rev["reviewed_at"])
                    if rev and rev.get("reviewed_at")
                    else None,
                    created_at=str(rev["created_at"])
                    if rev and rev.get("created_at")
                    else None,
                ),
            )
        )

    return eligible_list


@router.post("/{patient_id}/approve", response_model=DischargeDecisionResponse)
async def approve_discharge(
    patient_id: str,
    payload: DischargeApproveRequest,
    current_user: AuthenticatedUser = Depends(require_roles(StaffRole.DOCTOR)),
) -> DischargeDecisionResponse:
    """Doctor-only approval: discharge patient, free bed, record audit, notify Admin & Nurse."""
    db = get_db_client()
    patient, _readings, recovery = _load_patient_and_recovery(db, patient_id)
    beds_map = fetch_beds_map(db)
    profiles_map = fetch_profiles_map(db)

    now_iso = datetime.now(timezone.utc).isoformat()
    bed_id = str(patient["bed_id"]) if patient.get("bed_id") else None
    bed = beds_map.get(bed_id) if bed_id else None
    bed_label = f"{bed['bed_number']} ({bed['ward']})" if bed else None

    note_parts = []
    if payload.clinical_notes and payload.clinical_notes.strip():
        note_parts.append(payload.clinical_notes.strip())
    if bed_label:
        note_parts.append(f"Discharged from Bed {bed_label}.")
    final_notes = " ".join(note_parts) if note_parts else "Discharge approved by clinician."

    try:
        # Clear bed_id on discharged patient so the UNIQUE constraint on patients.bed_id
        # allows future admissions to reuse the freed bed.
        db.table("patients").update(
            {"status": "discharged", "bed_id": None}
        ).eq("id", patient_id).execute()

        if bed_id:
            db.table("beds").update({"status": "available"}).eq("id", bed_id).execute()
    except Exception as exc:
        raise handle_db_error(exc, "updating patient and bed on discharge approval") from exc

    review = _upsert_discharge_review(
        db=db,
        patient_id=patient_id,
        doctor_id=current_user.id,
        new_status="approved",
        afebrile_hours=float(recovery["streak_days"] * 24),
        clinical_notes=final_notes,
        reviewed_at=now_iso,
        discharged_at=now_iso,
    )

    sent_count = _send_discharge_notifications(
        db=db,
        profiles_map=profiles_map,
        patient=patient,
        notif_type="discharge_approved",
        title=f"Discharge Approved: {patient['full_name']}",
        message=(
            f"{current_user.full_name} approved discharge for {patient['full_name']} "
            f"({patient['mrn']})."
            + (f" Bed {bed_label} is now available." if bed_label else "")
        ),
        notify_admins=True,
        notify_nurse=True,
    )

    return DischargeDecisionResponse(
        patient_id=patient_id,
        patient_status="discharged",
        bed_id=bed_id,
        bed_status="available" if bed_id else None,
        review_id=str(review["id"]),
        review_status="approved",
        reviewed_by=current_user.id,
        reviewed_by_name=current_user.full_name,
        reviewed_at=now_iso,
        discharged_at=now_iso,
        clinical_notes=final_notes,
        notifications_sent=sent_count,
    )


@router.post("/{patient_id}/reject", response_model=DischargeDecisionResponse)
async def reject_discharge(
    patient_id: str,
    payload: DischargeRejectRequest,
    current_user: AuthenticatedUser = Depends(require_roles(StaffRole.DOCTOR)),
) -> DischargeDecisionResponse:
    """Doctor-only rejection: record clinical reason and return patient to admitted status."""
    db = get_db_client()
    patient, _readings, recovery = _load_patient_and_recovery(db, patient_id)
    profiles_map = fetch_profiles_map(db)

    now_iso = datetime.now(timezone.utc).isoformat()
    reason = payload.reason.strip()

    try:
        db.table("patients").update({"status": "admitted"}).eq("id", patient_id).execute()
    except Exception as exc:
        raise handle_db_error(exc, "returning patient to admitted status") from exc

    review = _upsert_discharge_review(
        db=db,
        patient_id=patient_id,
        doctor_id=current_user.id,
        new_status="rejected",
        afebrile_hours=float(recovery["streak_days"] * 24),
        clinical_notes=reason,
        reviewed_at=now_iso,
        discharged_at=None,
    )

    sent_count = _send_discharge_notifications(
        db=db,
        profiles_map=profiles_map,
        patient=patient,
        notif_type="system",
        title=f"Discharge Deferred: {patient['full_name']}",
        message=(
            f"{current_user.full_name} rejected discharge for {patient['full_name']} "
            f"({patient['mrn']}). Reason: {reason}"
        ),
        notify_admins=False,
        notify_nurse=True,
    )

    return DischargeDecisionResponse(
        patient_id=patient_id,
        patient_status="admitted",
        bed_id=str(patient["bed_id"]) if patient.get("bed_id") else None,
        bed_status="occupied" if patient.get("bed_id") else None,
        review_id=str(review["id"]),
        review_status="rejected",
        reviewed_by=current_user.id,
        reviewed_by_name=current_user.full_name,
        reviewed_at=now_iso,
        discharged_at=None,
        clinical_notes=reason,
        notifications_sent=sent_count,
    )
