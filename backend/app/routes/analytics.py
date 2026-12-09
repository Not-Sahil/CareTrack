from fastapi import APIRouter, Depends

from app.core.security import AuthenticatedUser, StaffRole, require_roles
from app.schemas.analytics import AnalyticsOverviewOut, WardCapacityStat
from app.schemas.common import ModuleStatusResponse
from app.services.clinical_service import fetch_patient_readings
from app.services.db import get_db_client, handle_db_error
from app.services.recovery import calculate_recovery_progress

router = APIRouter(prefix="/analytics", tags=["Dashboard Analytics"])


@router.get("/status", response_model=ModuleStatusResponse)
async def analytics_module_status(
    current_user: AuthenticatedUser = Depends(
        require_roles(StaffRole.ADMIN, StaffRole.DOCTOR)
    ),
) -> ModuleStatusResponse:
    """Admin/Doctor-only endpoint for hospital analytics readiness."""
    return ModuleStatusResponse(
        module="analytics",
        status="active",
        message="Dashboard analytics connected to live Supabase PostgreSQL data.",
        requested_by_role=current_user.role.value,
    )


@router.get("/admin-check", response_model=ModuleStatusResponse)
async def admin_only_check(
    current_user: AuthenticatedUser = Depends(require_roles(StaffRole.ADMIN)),
) -> ModuleStatusResponse:
    """Admin-only endpoint verifying strict administrative RBAC enforcement."""
    return ModuleStatusResponse(
        module="analytics-admin",
        status="active",
        message="Admin-only hospital analytics access granted.",
        requested_by_role=current_user.role.value,
    )


@router.get("/overview", response_model=AnalyticsOverviewOut)
async def analytics_overview(
    _current_user: AuthenticatedUser = Depends(
        require_roles(StaffRole.ADMIN, StaffRole.DOCTOR)
    ),
) -> AnalyticsOverviewOut:
    """Compute live hospital bed capacity and patient recovery analytics."""
    db = get_db_client()
    try:
        beds_res = db.table("beds").select("id, ward, status").order("ward").execute()
        patients_res = (
            db.table("patients")
            .select("id, status")
            .neq("status", "discharged")
            .execute()
        )
    except Exception as exc:
        raise handle_db_error(exc, "computing analytics overview") from exc

    beds = beds_res.data or []
    active_patients = patients_res.data or []
    patient_ids = [str(p["id"]) for p in active_patients]
    readings_by_patient = fetch_patient_readings(db, patient_ids)

    ward_stats: dict[str, dict[str, int]] = {}
    occupied = available = discharged = maintenance = 0

    for bed in beds:
        ward = bed["ward"]
        status = bed["status"]
        ws = ward_stats.setdefault(
            ward,
            {
                "total": 0,
                "occupied": 0,
                "available": 0,
                "discharged": 0,
                "maintenance": 0,
            },
        )
        ws["total"] += 1
        if status == "occupied":
            occupied += 1
            ws["occupied"] += 1
        elif status == "available":
            available += 1
            ws["available"] += 1
        elif status == "discharged":
            discharged += 1
            ws["discharged"] += 1
        elif status == "maintenance":
            maintenance += 1
            ws["maintenance"] += 1

    review_eligible = 0
    fever_alerts = 0
    for pid in patient_ids:
        rec = calculate_recovery_progress(readings_by_patient.get(pid, []))
        if rec["eligible_for_review"]:
            review_eligible += 1
        fever_alerts += rec["fever_count"]

    return AnalyticsOverviewOut(
        total_beds=len(beds),
        occupied_beds=occupied,
        available_beds=available,
        discharged_beds=discharged,
        maintenance_beds=maintenance,
        active_patients=len(active_patients),
        review_eligible_patients=review_eligible,
        fever_alerts_count=fever_alerts,
        wards=[
            WardCapacityStat(ward=w, **counts)
            for w, counts in sorted(ward_stats.items())
        ],
    )
