FEVER_THRESHOLD_CELSIUS = 38.0
MIN_TEMPERATURE_CELSIUS = 30.0
MAX_TEMPERATURE_CELSIUS = 45.0

REQUIRED_SLOTS = ("morning", "afternoon", "evening")
SLOT_LABELS = {
    "morning": "Morning (06:00 - 12:00)",
    "afternoon": "Afternoon (12:00 - 18:00)",
    "evening": "Evening (18:00 - 24:00)",
}

REQUIRED_QUALIFYING_DAYS = 3
MEASUREMENT_SITES = ("oral", "tympanic", "axillary", "temporal", "rectal")

