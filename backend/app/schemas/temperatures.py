from datetime import date
from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field, field_validator

from app.core.clinical_rules import MAX_TEMPERATURE_CELSIUS, MIN_TEMPERATURE_CELSIUS


class ReadingSlot(str, Enum):
    """Scheduled daily temperature reading slots."""

    MORNING = "morning"
    AFTERNOON = "afternoon"
    EVENING = "evening"


class MeasurementSite(str, Enum):
    """Clinical thermometer measurement sites."""

    ORAL = "oral"
    TYMPANIC = "tympanic"
    AXILLARY = "axillary"
    TEMPORAL = "temporal"
    RECTAL = "rectal"


class TemperatureCreateRequest(BaseModel):
    """Validated payload for recording a scheduled temperature reading."""

    patient_id: str = Field(..., min_length=1)
    temperature_celsius: float = Field(
        ...,
        ge=MIN_TEMPERATURE_CELSIUS,
        le=MAX_TEMPERATURE_CELSIUS,
    )
    reading_slot: ReadingSlot
    reading_date: Optional[date] = None
    measurement_site: MeasurementSite = MeasurementSite.ORAL
    notes: Optional[str] = Field(default=None, max_length=500)

    @field_validator("reading_date")
    @classmethod
    def validate_reading_date(cls, value: Optional[date]) -> Optional[date]:
        if value is not None and value > date.today():
            raise ValueError("Reading date cannot be in the future.")
        return value


class TemperatureReadingOut(BaseModel):
    """Recorded patient temperature reading."""

    id: str
    patient_id: str
    recorded_by: Optional[str] = None
    recorded_by_name: Optional[str] = None
    temperature_celsius: float
    is_fever: bool
    measurement_site: str
    reading_date: str
    reading_slot: str
    notes: Optional[str] = None
    recorded_at: str


class DayRecoveryStatus(BaseModel):
    """Per-day qualification status for recovery streak tracking."""

    date: str
    status: str
    recorded_slots: list[str]
    missing_slots: list[str]
    readings_count: int
    required_count: int
    max_temp_celsius: Optional[float] = None
    min_temp_celsius: Optional[float] = None
    has_fever: bool
    streak_after_day: int


class RecoveryProgressOut(BaseModel):
    """Complete recovery progress calculation for a patient."""

    streak_days: int
    progress_days: int
    required_days: int
    eligible_for_review: bool
    fever_threshold_celsius: float
    required_readings_per_day: int
    fever_count: int
    last_fever_at: Optional[str] = None
    last_fever_temp: Optional[float] = None
    summary_message: str
    daily_breakdown: list[DayRecoveryStatus]


class PendingCheckOut(BaseModel):
    """Pending daily temperature checks for an active patient."""

    patient_id: str
    mrn: str
    full_name: str
    bed_number: Optional[str] = None
    ward: Optional[str] = None
    reading_date: str
    recorded_slots: list[str]
    pending_slots: list[str]
    latest_temperature: Optional[float] = None
    latest_is_fever: bool = False


class DischargeReviewSummary(BaseModel):
    """Discharge review status visible on patient profile."""

    id: Optional[str] = None
    status: str
    afebrile_hours: float = 0
    clinical_notes: Optional[str] = None
    reviewed_at: Optional[str] = None
    created_at: Optional[str] = None


class PatientTemperatureHistoryOut(BaseModel):
    """Temperature history and recovery summary for a patient."""

    patient_id: str
    readings: list[TemperatureReadingOut]
    recovery: RecoveryProgressOut


class PatientDetailOut(BaseModel):
    """Complete detailed patient profile payload."""

    id: str
    mrn: str
    full_name: str
    date_of_birth: str
    gender: Optional[str] = None
    admission_date: str
    status: str
    diagnosis: Optional[str] = None
    notes: Optional[str] = None
    bed_id: Optional[str] = None
    bed_number: Optional[str] = None
    ward: Optional[str] = None
    bed_status: Optional[str] = None
    assigned_nurse_id: Optional[str] = None
    assigned_nurse_name: Optional[str] = None
    assigned_doctor_id: Optional[str] = None
    assigned_doctor_name: Optional[str] = None
    temperature_history: list[TemperatureReadingOut]
    fever_alerts: list[TemperatureReadingOut]
    recovery: RecoveryProgressOut
    discharge_review: DischargeReviewSummary

