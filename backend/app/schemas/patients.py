from datetime import date
from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field, field_validator


class PatientStatus(str, Enum):
    """Allowed patient lifecycle statuses."""

    ADMITTED = "admitted"
    UNDER_REVIEW = "under_review"
    READY_FOR_DISCHARGE = "ready_for_discharge"
    DISCHARGED = "discharged"


class PatientGender(str, Enum):
    """Supported patient gender options."""

    MALE = "male"
    FEMALE = "female"
    OTHER = "other"
    UNSPECIFIED = "unspecified"


class StaffMemberOut(BaseModel):
    """Active clinical staff member for assignment dropdowns."""

    id: str
    full_name: str
    email: str
    role: str
    department: Optional[str] = None


class PatientCreateRequest(BaseModel):
    """Validated payload to register/admit a new patient."""

    mrn: str = Field(..., min_length=3, max_length=40)
    full_name: str = Field(..., min_length=2, max_length=120)
    date_of_birth: date
    gender: PatientGender = PatientGender.UNSPECIFIED
    bed_id: Optional[str] = None
    assigned_nurse_id: Optional[str] = None
    assigned_doctor_id: Optional[str] = None
    diagnosis: Optional[str] = Field(default=None, max_length=500)
    notes: Optional[str] = Field(default=None, max_length=1000)

    @field_validator("mrn")
    @classmethod
    def normalize_mrn(cls, value: str) -> str:
        cleaned = value.strip().upper()
        if len(cleaned) < 3:
            raise ValueError("MRN must be at least 3 characters.")
        return cleaned

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Patient full name must be at least 2 characters.")
        return cleaned

    @field_validator("date_of_birth")
    @classmethod
    def validate_dob(cls, value: date) -> date:
        if value > date.today():
            raise ValueError("Date of birth cannot be in the future.")
        return value


class PatientAssignBedRequest(BaseModel):
    """Request to assign or reassign an available bed to a patient."""

    bed_id: str = Field(..., min_length=1)


class RecoverySummaryCompact(BaseModel):
    """Compact recovery progress summary for patient list views."""

    streak_days: int
    progress_days: int
    required_days: int
    eligible_for_review: bool
    fever_count: int


class PatientOut(BaseModel):
    """Patient summary for Admin and Nurse dashboards."""

    id: str
    mrn: str
    full_name: str
    date_of_birth: str
    gender: Optional[str] = None
    admission_date: str
    status: PatientStatus
    bed_id: Optional[str] = None
    bed_number: Optional[str] = None
    ward: Optional[str] = None
    assigned_nurse_id: Optional[str] = None
    assigned_nurse_name: Optional[str] = None
    assigned_doctor_id: Optional[str] = None
    assigned_doctor_name: Optional[str] = None
    diagnosis: Optional[str] = None
    notes: Optional[str] = None
    latest_temperature: Optional[float] = None
    latest_temperature_at: Optional[str] = None
    latest_is_fever: bool = False
    recovery: RecoverySummaryCompact

