from pydantic import BaseModel


class WardCapacityStat(BaseModel):
    """Bed capacity breakdown for a single hospital ward."""

    ward: str
    total: int
    occupied: int
    available: int
    discharged: int
    maintenance: int


class AnalyticsOverviewOut(BaseModel):
    """Live hospital capacity and monitoring analytics."""

    total_beds: int
    occupied_beds: int
    available_beds: int
    discharged_beds: int
    maintenance_beds: int
    active_patients: int
    review_eligible_patients: int
    fever_alerts_count: int
    wards: list[WardCapacityStat]

