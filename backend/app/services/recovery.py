from datetime import date, datetime, timedelta, timezone
from typing import Any, Optional

from app.core.clinical_rules import (
    FEVER_THRESHOLD_CELSIUS,
    REQUIRED_QUALIFYING_DAYS,
    REQUIRED_SLOTS,
)


def _parse_reading_date(reading: dict[str, Any]) -> date:
    raw_date = reading.get("reading_date")
    if isinstance(raw_date, date) and not isinstance(raw_date, datetime):
        return raw_date
    if isinstance(raw_date, str) and raw_date:
        return date.fromisoformat(raw_date[:10])
    recorded_at = reading.get("recorded_at")
    if isinstance(recorded_at, str) and recorded_at:
        return date.fromisoformat(recorded_at[:10])
    return datetime.now(timezone.utc).date()


def calculate_recovery_progress(
    readings: list[dict[str, Any]],
    reference_date: Optional[date] = None,
) -> dict[str, Any]:
    """Compute consecutive qualifying fever-free recovery days.

    Rules:
    - Three consecutive qualifying fever-free days are required.
    - A day qualifies only when all required slots (morning, afternoon, evening)
      are recorded and every reading is strictly below 38.0 C.
    - Missing readings never count as fever-free; past incomplete days reset streak.
    - Any fever reading (>= 38.0 C) immediately resets the recovery streak to 0.
    - Reaching 3 qualifying days makes the patient eligible for doctor review,
      never automatic discharge.
    """
    today = reference_date or datetime.now(timezone.utc).date()

    fever_readings = [
        r
        for r in readings
        if float(r["temperature_celsius"]) >= FEVER_THRESHOLD_CELSIUS
    ]
    fever_readings_sorted = sorted(
        fever_readings,
        key=lambda r: str(r.get("recorded_at") or r.get("reading_date") or ""),
        reverse=True,
    )
    last_fever = fever_readings_sorted[0] if fever_readings_sorted else None

    if not readings:
        return {
            "streak_days": 0,
            "progress_days": 0,
            "required_days": REQUIRED_QUALIFYING_DAYS,
            "eligible_for_review": False,
            "fever_threshold_celsius": FEVER_THRESHOLD_CELSIUS,
            "required_readings_per_day": len(REQUIRED_SLOTS),
            "fever_count": 0,
            "last_fever_at": None,
            "last_fever_temp": None,
            "summary_message": "No temperature readings recorded yet. 0 of 3 qualifying days completed.",
            "daily_breakdown": [],
        }

    grouped: dict[date, list[dict[str, Any]]] = {}
    for reading in readings:
        r_date = _parse_reading_date(reading)
        grouped.setdefault(r_date, []).append(reading)

    min_date = min(grouped.keys())
    max_date = max(max(grouped.keys()), today)

    streak = 0
    daily_breakdown: list[dict[str, Any]] = []
    cursor = min_date

    while cursor <= max_date:
        day_readings = grouped.get(cursor, [])
        recorded_slots = sorted(
            {
                str(r.get("reading_slot", ""))
                for r in day_readings
                if r.get("reading_slot") in REQUIRED_SLOTS
            }
        )
        missing_slots = [s for s in REQUIRED_SLOTS if s not in recorded_slots]
        has_fever = any(
            float(r["temperature_celsius"]) >= FEVER_THRESHOLD_CELSIUS
            for r in day_readings
        )
        temps = [float(r["temperature_celsius"]) for r in day_readings]
        max_temp = max(temps) if temps else None
        min_temp = min(temps) if temps else None

        if has_fever:
            day_status = "fever"
            streak = 0
        elif len(missing_slots) == 0:
            day_status = "qualifying"
            streak += 1
        elif cursor == today and not any(d > today for d in grouped.keys()):
            day_status = "in_progress"
        else:
            day_status = "incomplete"
            streak = 0

        if day_readings or cursor >= today - timedelta(days=2):
            daily_breakdown.append(
                {
                    "date": cursor.isoformat(),
                    "status": day_status,
                    "recorded_slots": recorded_slots,
                    "missing_slots": missing_slots,
                    "readings_count": len(day_readings),
                    "required_count": len(REQUIRED_SLOTS),
                    "max_temp_celsius": max_temp,
                    "min_temp_celsius": min_temp,
                    "has_fever": has_fever,
                    "streak_after_day": streak,
                }
            )

        cursor += timedelta(days=1)

    eligible = streak >= REQUIRED_QUALIFYING_DAYS
    progress_days = min(streak, REQUIRED_QUALIFYING_DAYS)

    if eligible:
        summary = (
            f"Eligible for doctor review ({streak} consecutive qualifying "
            f"fever-free days completed)."
        )
    elif last_fever and streak == 0:
        summary = (
            f"Recovery streak reset ({streak}/{REQUIRED_QUALIFYING_DAYS} days). "
            "Requires 3 consecutive days with all 3 checks below 38.0 C."
        )
    else:
        summary = (
            f"{progress_days} of {REQUIRED_QUALIFYING_DAYS} consecutive "
            "qualifying fever-free days completed."
        )

    daily_breakdown.sort(key=lambda item: item["date"], reverse=True)

    return {
        "streak_days": streak,
        "progress_days": progress_days,
        "required_days": REQUIRED_QUALIFYING_DAYS,
        "eligible_for_review": eligible,
        "fever_threshold_celsius": FEVER_THRESHOLD_CELSIUS,
        "required_readings_per_day": len(REQUIRED_SLOTS),
        "fever_count": len(fever_readings),
        "last_fever_at": (
            str(last_fever.get("recorded_at") or last_fever.get("reading_date"))
            if last_fever
            else None
        ),
        "last_fever_temp": (
            float(last_fever["temperature_celsius"]) if last_fever else None
        ),
        "summary_message": summary,
        "daily_breakdown": daily_breakdown,
    }

