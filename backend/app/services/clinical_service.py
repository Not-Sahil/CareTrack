from datetime import datetime, timezone
from typing import Any, Optional

from supabase import Client

from app.core.clinical_rules import FEVER_THRESHOLD_CELSIUS
from app.core.exceptions import AppError
from app.services.db import handle_db_error
from app.services.recovery import calculate_recovery_progress


def fetch_profiles_map(db: Client) -> dict[str, dict[str, Any]]:
    """Fetch staff profiles indexed by user ID."""
    try:
        res = (
            db.table("profiles")
            .select("id, full_name, email, role, department, is_active")
            .execute()
        )
    except Exception as exc:
        raise handle_db_error(exc, "loading staff profiles") from exc
    return {str(row["id"]): row for row in (res.data or [])}


def fetch_beds_map(db: Client) -> dict[str, dict[str, Any]]:
    """Fetch all hospital beds indexed by bed ID."""
    try:
        res = (
            db.table("beds")
            .select("id, bed_number, ward, status, updated_at")
            .order("bed_number")
            .execute()
        )
    except Exception as exc:
        raise handle_db_error(exc, "loading hospital beds") from exc
    return {str(row["id"]): row for row in (res.data or [])}


def fetch_patient_readings(db: Client, patient_ids: Optional[list[str]] = None) -> dict[str, list[dict[str, Any]]]:
    """Fetch temperature readings grouped by patient_id."""
    try:
        query = (
            db.table("temperature_readings")
            .select(
                "id, patient_id, recorded_by, temperature_celsius, is_fever, "
                "measurement_site, reading_date, reading_slot, notes, recorded_at"
            )
            .order("recorded_at", desc=True)
        )
        if patient_ids is not None:
            if not patient_ids:
                return {}
            query = query.in_("patient_id", patient_ids)
        res = query.execute()
    except Exception as exc:
        raise handle_db_error(exc, "loading temperature readings") from exc

    grouped: dict[str, list[dict[str, Any]]] = {}
    for row in res.data or []:
        grouped.setdefault(str(row["patient_id"]), []).append(row)
    return grouped


def format_reading(row: dict[str, Any], profiles_map: dict[str, dict[str, Any]]) -> dict[str, Any]:
    """Normalize a temperature reading row for API output."""
    recorded_by = str(row["recorded_by"]) if row.get("recorded_by") else None
    temp = float(row["temperature_celsius"])
    is_fever = (
        bool(row["is_fever"])
        if row.get("is_fever") is not None
        else temp >= FEVER_THRESHOLD_CELSIUS
    )
    reading_date = str(row.get("reading_date") or str(row.get("recorded_at", ""))[:10])
    return {
        "id": str(row["id"]),
        "patient_id": str(row["patient_id"]),
        "recorded_by": recorded_by,
        "recorded_by_name": (
            profiles_map[recorded_by]["full_name"]
            if recorded_by and recorded_by in profiles_map
            else None
        ),
        "temperature_celsius": temp,
        "is_fever": is_fever,
        "measurement_site": str(row.get("measurement_site") or "oral"),
        "reading_date": reading_date,
        "reading_slot": str(row.get("reading_slot") or "morning"),
        "notes": row.get("notes"),
        "recorded_at": str(row.get("recorded_at") or ""),
    }


def enrich_patient_summary(
    patient: dict[str, Any],
    beds_map: dict[str, dict[str, Any]],
    profiles_map: dict[str, dict[str, Any]],
    readings: list[dict[str, Any]],
) -> dict[str, Any]:
    """Build PatientOut payload from raw patient + lookup maps."""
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

    recovery = calculate_recovery_progress(readings)
    latest = readings[0] if readings else None
    latest_temp = float(latest["temperature_celsius"]) if latest else None

    return {
        "id": str(patient["id"]),
        "mrn": patient["mrn"],
        "full_name": patient["full_name"],
        "date_of_birth": str(patient["date_of_birth"]),
        "gender": patient.get("gender"),
        "admission_date": str(patient["admission_date"]),
        "status": patient["status"],
        "bed_id": bed_id,
        "bed_number": bed["bed_number"] if bed else None,
        "ward": bed["ward"] if bed else None,
        "assigned_nurse_id": nurse_id,
        "assigned_nurse_name": (
            profiles_map[nurse_id]["full_name"]
            if nurse_id and nurse_id in profiles_map
            else None
        ),
        "assigned_doctor_id": doctor_id,
        "assigned_doctor_name": (
            profiles_map[doctor_id]["full_name"]
            if doctor_id and doctor_id in profiles_map
            else None
        ),
        "diagnosis": patient.get("diagnosis"),
        "notes": patient.get("notes"),
        "latest_temperature": latest_temp,
        "latest_temperature_at": str(latest["recorded_at"]) if latest else None,
        "latest_is_fever": bool(
            latest_temp is not None and latest_temp >= FEVER_THRESHOLD_CELSIUS
        ),
        "recovery": {
            "streak_days": recovery["streak_days"],
            "progress_days": recovery["progress_days"],
            "required_days": recovery["required_days"],
            "eligible_for_review": recovery["eligible_for_review"],
            "fever_count": recovery["fever_count"],
        },
    }


def sync_patient_review_eligibility(
    db: Client,
    patient: dict[str, Any],
    readings: list[dict[str, Any]],
    actor_id: str,
    latest_temp_celsius: float,
) -> dict[str, Any]:
    """Recalculate recovery and sync review eligibility without auto-discharging."""
    recovery = calculate_recovery_progress(readings)
    patient_id = str(patient["id"])
    current_status = patient["status"]

    if current_status == "discharged":
        return recovery

    if latest_temp_celsius >= FEVER_THRESHOLD_CELSIUS:
        if current_status in ("under_review", "ready_for_discharge"):
            db.table("patients").update({"status": "admitted"}).eq(
                "id", patient_id
            ).execute()

        # Notify assigned clinician(s) of fever alert
        for recipient_key in ("assigned_doctor_id", "assigned_nurse_id"):
            recipient_id = patient.get(recipient_key)
            if recipient_id:
                try:
                    db.table("notifications").insert(
                        {
                            "recipient_id": str(recipient_id),
                            "patient_id": patient_id,
                            "type": "fever_alert",
                            "title": f"Fever Alert: {patient['full_name']}",
                            "message": (
                                f"Recorded {latest_temp_celsius:.1f} C "
                                f"(>= {FEVER_THRESHOLD_CELSIUS:.1f} C). "
                                "Recovery streak reset to 0 days."
                            ),
                        }
                    ).execute()
                except Exception:
                    pass
        return recovery

    if recovery["eligible_for_review"]:
        if current_status == "admitted":
            db.table("patients").update({"status": "under_review"}).eq(
                "id", patient_id
            ).execute()

        existing_reviews = (
            db.table("discharge_reviews")
            .select("id, status")
            .eq("patient_id", patient_id)
            .eq("status", "pending")
            .limit(1)
            .execute()
        )
        afebrile_hours = float(recovery["streak_days"] * 24)
        if not (existing_reviews.data or []):
            db.table("discharge_reviews").insert(
                {
                    "patient_id": patient_id,
                    "initiated_by": actor_id,
                    "reviewed_by": patient.get("assigned_doctor_id"),
                    "status": "pending",
                    "afebrile_hours": afebrile_hours,
                    "clinical_notes": (
                        "Patient completed 3 consecutive qualifying fever-free days "
                        "and is eligible for doctor review."
                    ),
                }
            ).execute()

            if patient.get("assigned_doctor_id"):
                try:
                    db.table("notifications").insert(
                        {
                            "recipient_id": str(patient["assigned_doctor_id"]),
                            "patient_id": patient_id,
                            "type": "discharge_ready",
                            "title": f"Doctor Review Ready: {patient['full_name']}",
                            "message": (
                                "Patient completed 3 consecutive qualifying fever-free days "
                                "and awaits clinician discharge review."
                            ),
                        }
                    ).execute()
                except Exception:
                    pass
        else:
            review_id = existing_reviews.data[0]["id"]
            db.table("discharge_reviews").update(
                {"afebrile_hours": afebrile_hours}
            ).eq("id", review_id).execute()

    return recovery

