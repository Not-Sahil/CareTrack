from enum import Enum
from typing import Optional

from pydantic import BaseModel


class BedStatus(str, Enum):
    """Allowed hospital bed statuses."""

    AVAILABLE = "available"
    OCCUPIED = "occupied"
    DISCHARGED = "discharged"
    MAINTENANCE = "maintenance"
    RESERVED = "reserved"


class BedOccupantSummary(BaseModel):
    """Minimal patient reference for an occupied bed."""

    id: str
    mrn: str
    full_name: str
    status: str


class BedOut(BaseModel):
    """Hospital bed record with optional current occupant."""

    id: str
    bed_number: str
    ward: str
    status: BedStatus
    patient: Optional[BedOccupantSummary] = None
    updated_at: Optional[str] = None


class BedSummary(BaseModel):
    """Aggregate hospital bed capacity counts."""

    total: int
    available: int
    occupied: int
    discharged: int
    maintenance: int
    reserved: int


class BedListResponse(BaseModel):
    """Response payload for bed inventory listing."""

    summary: BedSummary
    beds: list[BedOut]


class BedStatusUpdateRequest(BaseModel):
    """Request to update a non-occupied bed status."""

    status: BedStatus

