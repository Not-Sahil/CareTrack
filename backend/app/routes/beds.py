from typing import Optional

from fastapi import APIRouter, Depends, Query

from app.core.exceptions import AppError
from app.core.security import AuthenticatedUser, StaffRole, require_roles
from app.schemas.beds import (
    BedListResponse,
    BedOccupantSummary,
    BedOut,
    BedStatus,
    BedStatusUpdateRequest,
    BedSummary,
)
from app.services.db import get_db_client, handle_db_error

router = APIRouter(prefix="/beds", tags=["Beds"])


@router.get("", response_model=BedListResponse)
async def list_beds(
    status: Optional[BedStatus] = Query(default=None),
    ward: Optional[str] = Query(default=None),
    _current_user: AuthenticatedUser = Depends(
        require_roles(StaffRole.ADMIN, StaffRole.NURSE, StaffRole.DOCTOR)
    ),
) -> BedListResponse:
    """List all hospital beds with live capacity summary counts."""
    db = get_db_client()
    try:
        beds_res = (
            db.table("beds")
            .select("id, bed_number, ward, status, updated_at")
            .order("bed_number")
            .execute()
        )
        patients_res = (
            db.table("patients")
            .select("id, mrn, full_name, status, bed_id")
            .neq("status", "discharged")
            .execute()
        )
    except Exception as exc:
        raise handle_db_error(exc, "listing hospital beds") from exc

    all_beds = beds_res.data or []
    occupants_by_bed = {
        str(p["bed_id"]): BedOccupantSummary(
            id=str(p["id"]),
            mrn=p["mrn"],
            full_name=p["full_name"],
            status=p["status"],
        )
        for p in (patients_res.data or [])
        if p.get("bed_id")
    }

    counts = {s.value: 0 for s in BedStatus}
    for bed in all_beds:
        bed_status = bed.get("status", "available")
        counts[bed_status] = counts.get(bed_status, 0) + 1

    filtered = []
    ward_filter = ward.strip().lower() if ward else None
    for bed in all_beds:
        if status and bed["status"] != status.value:
            continue
        if ward_filter and ward_filter not in bed["ward"].lower():
            continue
        bed_id = str(bed["id"])
        filtered.append(
            BedOut(
                id=bed_id,
                bed_number=bed["bed_number"],
                ward=bed["ward"],
                status=BedStatus(bed["status"]),
                patient=occupants_by_bed.get(bed_id),
                updated_at=str(bed.get("updated_at") or ""),
            )
        )

    return BedListResponse(
        summary=BedSummary(
            total=len(all_beds),
            available=counts["available"],
            occupied=counts["occupied"],
            discharged=counts["discharged"],
            maintenance=counts["maintenance"],
            reserved=counts["reserved"],
        ),
        beds=filtered,
    )


@router.patch("/{bed_id}", response_model=BedOut)
async def update_bed_status(
    bed_id: str,
    payload: BedStatusUpdateRequest,
    _current_user: AuthenticatedUser = Depends(
        require_roles(StaffRole.ADMIN, StaffRole.NURSE)
    ),
) -> BedOut:
    """Update status of a bed (for turnover from discharged -> available/maintenance)."""
    db = get_db_client()
    try:
        bed_res = (
            db.table("beds")
            .select("id, bed_number, ward, status, updated_at")
            .eq("id", bed_id)
            .limit(1)
            .execute()
        )
    except Exception as exc:
        raise handle_db_error(exc, "looking up bed") from exc

    if not (bed_res.data or []):
        raise AppError("Bed not found.", status_code=404, code="bed_not_found")

    current_bed = bed_res.data[0]
    if payload.status == BedStatus.OCCUPIED:
        raise AppError(
            "Beds become occupied only when assigned to a patient.",
            status_code=400,
            code="invalid_bed_transition",
        )

    try:
        occupant_res = (
            db.table("patients")
            .select("id")
            .eq("bed_id", bed_id)
            .neq("status", "discharged")
            .limit(1)
            .execute()
        )
    except Exception as exc:
        raise handle_db_error(exc, "checking bed occupancy") from exc

    if occupant_res.data:
        raise AppError(
            "Cannot change status of a bed occupied by an active patient.",
            status_code=409,
            code="bed_occupied",
        )

    try:
        updated_res = (
            db.table("beds")
            .update({"status": payload.status.value})
            .eq("id", bed_id)
            .execute()
        )
    except Exception as exc:
        raise handle_db_error(exc, "updating bed status") from exc

    updated = (updated_res.data or [current_bed])[0]
    return BedOut(
        id=str(updated["id"]),
        bed_number=updated["bed_number"],
        ward=updated["ward"],
        status=BedStatus(updated["status"]),
        patient=None,
        updated_at=str(updated.get("updated_at") or ""),
    )

