from typing import Optional

from pydantic import BaseModel, Field, field_validator

from app.schemas.patients import RecoverySummaryCompact
from app.schemas.temperatures import DischargeReviewSummary


class DischargeApproveRequest(BaseModel):
    """Payload for Doctor-only discharge approval."""

    clinical_notes: Optional[str] = Field(default=None, max_length=1000)


class DischargeRejectRequest(BaseModel):
    """Payload for Doctor-only discharge rejection (reason required)."""

    reason: str = Field(..., min_length=3, max_length=1000)

    @field_validator("reason")
    @classmethod
    def validate_reason_not_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError(
                "A clinical reason of at least 3 characters is required when rejecting discharge."
            )
        return cleaned


class EligiblePatientOut(BaseModel):
    """Patient eligible for doctor discharge review."""

    id: str
    mrn: str
    full_name: str
    date_of_birth: str
    admission_date: str
    status: str
    bed_id: Optional[str] = None
    bed_number: Optional[str] = None
    ward: Optional[str] = None
    assigned_nurse_id: Optional[str] = None
    assigned_nurse_name: Optional[str] = None
    assigned_doctor_id: Optional[str] = None
    assigned_doctor_name: Optional[str] = None
    diagnosis: Optional[str] = None
    latest_temperature: Optional[float] = None
    latest_temperature_at: Optional[str] = None
    recovery: RecoverySummaryCompact
    review: DischargeReviewSummary


class DischargeDecisionResponse(BaseModel):
    """Response after Doctor approves or rejects a patient's discharge."""

    patient_id: str
    patient_status: str
    bed_id: Optional[str] = None
    bed_status: Optional[str] = None
    review_id: str
    review_status: str
    reviewed_by: str
    reviewed_by_name: str
    reviewed_at: str
    discharged_at: Optional[str] = None
    clinical_notes: Optional[str] = None
    notifications_sent: int


class NotificationOut(BaseModel):
    """Staff notification record."""

    id: str
    recipient_id: str
    patient_id: Optional[str] = None
    type: str
    title: str
    message: str
    is_read: bool
    created_at: str

