from typing import Optional

from fastapi import APIRouter, Depends, Query

from app.core.exceptions import AppError
from app.core.security import AuthenticatedUser, StaffRole, require_roles
from app.schemas.common import ModuleStatusResponse
from app.schemas.patients import (
    PatientAssignBedRequest,
    PatientCreateRequest,
    PatientOut,
    PatientStatus,
    StaffMemberOut,
)
from app.schemas.temperatures import DischargeReviewSummary, PatientDetailOut
from app.services.clinical_service import (
    enrich_patient_summary,
    fetch_beds_map,
    fetch_patient_readings,
    fetch_profiles_map,
    format_reading,
)
from app.services.db import get_db_client, handle_db_error
from app.services.recovery import calculate_recovery_progress

router = APIRouter(prefix="/patients", tags=["Patients"])


@router.get("/status", response_model=ModuleStatusResponse)
async def patients_module_status(
    current_user: AuthenticatedUser = Depends(
        require_roles(StaffRole.NURSE, StaffRole.DOCTOR, StaffRole.ADMIN)
    ),
) -> ModuleStatusResponse:
    """Role-protected endpoint for patients module readiness."""
    return ModuleStatusResponse(
        module="patients",
        status="active",
        message="Patient management routes connected to Supabase PostgreSQL.",
        requested_by_role=current_user.role.value,
    )


@router.get("/staff", response_model=list[StaffMemberOut])
async def list_clinical_staff(
    role: Optional[StaffRole] = Query(default=None),
    _current_user: AuthenticatedUser = Depends(
        require_roles(StaffRole.ADMIN, StaffRole.NURSE, StaffRole.DOCTOR)
    ),
) -> list[StaffMemberOut]:
    """List active clinical staff for nurse/doctor assignment dropdowns."""
    db = get_db_client()
    try:
        query = (
            db.table("profiles")
            .select("id, full_name, email, role, department")
            .eq("is_active", True)
            .order("full_name")
        )
        if role:
            query = query.eq("role", role.value)
        res = query.execute()
    except Exception as exc:
        raise handle_db_error(exc, "loading clinical staff") from exc

    return [
        StaffMemberOut(
            id=str(row["id"]),
            full_name=row["full_name"],
            email=row["email"],
            role=row["role"],
            department=row.get("department"),
        )
        for row in (res.data or [])
    ]


@router.get("", response_model=list[PatientOut])
async def list_patients(
    search: Optional[str] = Query(default=None),
    status: Optional[PatientStatus] = Query(default=None),
    ward: Optional[str] = Query(default=None),
    assigned_to_me: bool = Query(default=False),
    current_user: AuthenticatedUser = Depends(
        require_roles(StaffRole.ADMIN, StaffRole.NURSE, StaffRole.DOCTOR)
    ),
) -> list[PatientOut]:
    """List patients with search, status, ward, and clinician assignment filters."""
    db = get_db_client()
    try:
        query = (
            db.table("patients")
            .select(
                "id, mrn, full_name, date_of_birth, gender, admission_date, status, "
                "bed_id, assigned_nurse_id, assigned_doctor_id, diagnosis, notes"
            )
            .order("admission_date", desc=True)
        )
        if status:
            query = query.eq("status", status.value)
        if assigned_to_me:
            if current_user.role == StaffRole.NURSE:
                query = query.eq("assigned_nurse_id", current_user.id)
            elif current_user.role == StaffRole.DOCTOR:
                query = query.eq("assigned_doctor_id", current_user.id)

        patients_res = query.execute()
    except Exception as exc:
        raise handle_db_error(exc, "listing patients") from exc

    raw_patients = patients_res.data or []
    if not raw_patients:
        return []

    beds_map = fetch_beds_map(db)
    profiles_map = fetch_profiles_map(db)
    patient_ids = [str(p["id"]) for p in raw_patients]
    readings_by_patient = fetch_patient_readings(db, patient_ids)

    search_term = search.strip().lower() if search else None
    ward_term = ward.strip().lower() if ward else None

    results: list[PatientOut] = []
    for row in raw_patients:
        enriched = enrich_patient_summary(
            row,
            beds_map,
            profiles_map,
            readings_by_patient.get(str(row["id"]), []),
        )
        if search_term:
            haystack = " ".join(
                [
                    enriched["full_name"],
                    enriched["mrn"],
                    enriched.get("bed_number") or "",
                    enriched.get("diagnosis") or "",
                ]
            ).lower()
            if search_term not in haystack:
                continue

        if ward_term:
            if not enriched.get("ward") or ward_term not in enriched["ward"].lower():
                continue

        results.append(PatientOut(**enriched))

    return results


@router.post("", response_model=PatientOut, status_code=201)
async def register_patient(
    payload: PatientCreateRequest,
    _current_user: AuthenticatedUser = Depends(require_roles(StaffRole.ADMIN)),
) -> PatientOut:
    """Register a new patient and optionally assign an available bed (Admin only)."""
    db = get_db_client()
    profiles_map = fetch_profiles_map(db)

    try:
        existing_mrn = (
            db.table("patients")
            .select("id")
            .eq("mrn", payload.mrn)
            .limit(1)
            .execute()
        )
    except Exception as exc:
        raise handle_db_error(exc, "checking duplicate MRN") from exc

    if existing_mrn.data:
        raise AppError(
            f"A patient with MRN '{payload.mrn}' already exists.",
            status_code=409,
            code="duplicate_mrn",
        )

    if payload.assigned_nurse_id:
        nurse = profiles_map.get(payload.assigned_nurse_id)
        if not nurse or nurse.get("role") != "nurse":
            raise AppError(
                "Assigned nurse ID must reference an active Nurse account.",
                status_code=400,
                code="invalid_nurse_assignment",
            )

    if payload.assigned_doctor_id:
        doctor = profiles_map.get(payload.assigned_doctor_id)
        if not doctor or doctor.get("role") != "doctor":
            raise AppError(
                "Assigned doctor ID must reference an active Doctor account.",
                status_code=400,
                code="invalid_doctor_assignment",
            )

    beds_map = fetch_beds_map(db)
    if payload.bed_id:
        bed = beds_map.get(payload.bed_id)
        if not bed:
            raise AppError("Selected bed not found.", status_code=404, code="bed_not_found")
        if bed["status"] != "available":
            raise AppError(
                f"Bed {bed['bed_number']} is currently '{bed['status']}' and unavailable.",
                status_code=409,
                code="bed_unavailable",
            )

    insert_data = {
        "mrn": payload.mrn,
        "full_name": payload.full_name,
        "date_of_birth": payload.date_of_birth.isoformat(),
        "gender": payload.gender.value,
        "status": "admitted",
        "bed_id": payload.bed_id or None,
        "assigned_nurse_id": payload.assigned_nurse_id or None,
        "assigned_doctor_id": payload.assigned_doctor_id or None,
        "diagnosis": payload.diagnosis,
        "notes": payload.notes,
    }

    try:
        created_res = db.table("patients").insert(insert_data).execute()
        created = (created_res.data or [])[0]
        if payload.bed_id:
            db.table("beds").update({"status": "occupied"}).eq(
                "id", payload.bed_id
            ).execute()
            beds_map[payload.bed_id]["status"] = "occupied"
    except Exception as exc:
        raise handle_db_error(exc, "registering patient") from exc

    return PatientOut(**enrich_patient_summary(created, beds_map, profiles_map, []))


@router.get("/{patient_id}", response_model=PatientDetailOut)
async def get_patient_detail(
    patient_id: str,
    _current_user: AuthenticatedUser = Depends(
        require_roles(StaffRole.ADMIN, StaffRole.NURSE, StaffRole.DOCTOR)
    ),
) -> PatientDetailOut:
    """Return full patient profile, vitals history, fever alerts, and recovery status."""
    db = get_db_client()
    try:
        res = (
            db.table("patients")
            .select(
                "id, mrn, full_name, date_of_birth, gender, admission_date, status, "
                "bed_id, assigned_nurse_id, assigned_doctor_id, diagnosis, notes"
            )
            .eq("id", patient_id)
            .limit(1)
            .execute()
        )
    except Exception as exc:
        raise handle_db_error(exc, "loading patient details") from exc

    if not (res.data or []):
        raise AppError("Patient not found.", status_code=404, code="patient_not_found")

    patient = res.data[0]
    beds_map = fetch_beds_map(db)
    profiles_map = fetch_profiles_map(db)
    readings = fetch_patient_readings(db, [patient_id]).get(patient_id, [])
    formatted_readings = [format_reading(r, profiles_map) for r in readings]
    fever_alerts = [r for r in formatted_readings if r["is_fever"]]
    recovery = calculate_recovery_progress(readings)

    try:
        review_res = (
            db.table("discharge_reviews")
            .select("id, status, afebrile_hours, clinical_notes, reviewed_at, created_at")
            .eq("patient_id", patient_id)
            .order("created_at", desc=True)
            .limit(1)
            .execute()
        )
    except Exception as exc:
        raise handle_db_error(exc, "loading discharge review status") from exc

    if review_res.data:
        rev = review_res.data[0]
        discharge_review = DischargeReviewSummary(
            id=str(rev["id"]),
            status=rev["status"],
            afebrile_hours=float(rev.get("afebrile_hours") or 0),
            clinical_notes=rev.get("clinical_notes"),
            reviewed_at=str(rev["reviewed_at"]) if rev.get("reviewed_at") else None,
            created_at=str(rev["created_at"]) if rev.get("created_at") else None,
        )
    else:
        discharge_review = DischargeReviewSummary(
            status="eligible_pending_sync" if recovery["eligible_for_review"] else "not_eligible",
            afebrile_hours=float(recovery["streak_days"] * 24),
            clinical_notes=(
                "Requires 3 consecutive qualifying fever-free days before doctor review."
                if not recovery["eligible_for_review"]
                else "Ready for doctor review."
            ),
        )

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

    return PatientDetailOut(
        id=str(patient["id"]),
        mrn=patient["mrn"],
        full_name=patient["full_name"],
        date_of_birth=str(patient["date_of_birth"]),
        gender=patient.get("gender"),
        admission_date=str(patient["admission_date"]),
        status=patient["status"],
        diagnosis=patient.get("diagnosis"),
        notes=patient.get("notes"),
        bed_id=bed_id,
        bed_number=bed["bed_number"] if bed else None,
        ward=bed["ward"] if bed else None,
        bed_status=bed["status"] if bed else None,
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
        temperature_history=formatted_readings,
        fever_alerts=fever_alerts,
        recovery=recovery,
        discharge_review=discharge_review,
    )


@router.post("/{patient_id}/assign-bed", response_model=PatientOut)
async def assign_bed_to_patient(
    patient_id: str,
    payload: PatientAssignBedRequest,
    _current_user: AuthenticatedUser = Depends(require_roles(StaffRole.ADMIN)),
) -> PatientOut:
    """Assign or transfer an active patient to an available bed (Admin only)."""
    db = get_db_client()
    try:
        patient_res = (
            db.table("patients")
            .select(
                "id, mrn, full_name, date_of_birth, gender, admission_date, status, "
                "bed_id, assigned_nurse_id, assigned_doctor_id, diagnosis, notes"
            )
            .eq("id", patient_id)
            .limit(1)
            .execute()
        )
    except Exception as exc:
        raise handle_db_error(exc, "loading patient for bed assignment") from exc

    if not (patient_res.data or []):
        raise AppError("Patient not found.", status_code=404, code="patient_not_found")

    patient = patient_res.data[0]
    if patient["status"] == "discharged":
        raise AppError(
            "Cannot assign a bed to a discharged patient.",
            status_code=409,
            code="patient_discharged",
        )

    beds_map = fetch_beds_map(db)
    target_bed = beds_map.get(payload.bed_id)
    if not target_bed:
        raise AppError("Target bed not found.", status_code=404, code="bed_not_found")
    if target_bed["status"] != "available":
        raise AppError(
            f"Bed {target_bed['bed_number']} is '{target_bed['status']}' and unavailable.",
            status_code=409,
            code="bed_unavailable",
        )

    previous_bed_id = str(patient["bed_id"]) if patient.get("bed_id") else None
    try:
        updated_res = (
            db.table("patients")
            .update({"bed_id": payload.bed_id})
            .eq("id", patient_id)
            .execute()
        )
        db.table("beds").update({"status": "occupied"}).eq("id", payload.bed_id).execute()
        beds_map[payload.bed_id]["status"] = "occupied"

        if previous_bed_id and previous_bed_id != payload.bed_id:
            db.table("beds").update({"status": "available"}).eq(
                "id", previous_bed_id
            ).execute()
            if previous_bed_id in beds_map:
                beds_map[previous_bed_id]["status"] = "available"
    except Exception as exc:
        raise handle_db_error(exc, "assigning bed to patient") from exc

    updated_patient = (updated_res.data or [patient])[0]
    updated_patient["bed_id"] = payload.bed_id
    profiles_map = fetch_profiles_map(db)
    readings = fetch_patient_readings(db, [patient_id]).get(patient_id, [])
    return PatientOut(
        **enrich_patient_summary(updated_patient, beds_map, profiles_map, readings)
    )
