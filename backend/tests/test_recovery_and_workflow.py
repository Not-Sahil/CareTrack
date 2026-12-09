from datetime import date
from types import SimpleNamespace
from unittest.mock import patch
import uuid

from fastapi.testclient import TestClient

from app.core.security import AuthenticatedUser, StaffRole, get_current_user
from app.main import app
from app.services.recovery import calculate_recovery_progress

client = TestClient(app)


# ---------------------------------------------------------------------------
# 1. Pure Recovery Tracking Engine Unit Tests
# ---------------------------------------------------------------------------


def test_recovery_requires_three_consecutive_qualifying_days():
    readings = []
    for day_str in ("2026-12-07", "2026-12-08", "2026-12-09"):
        for slot in ("morning", "afternoon", "evening"):
            readings.append(
                {
                    "reading_date": day_str,
                    "reading_slot": slot,
                    "temperature_celsius": 36.8,
                    "recorded_at": f"{day_str}T10:00:00+00:00",
                }
            )

    result = calculate_recovery_progress(readings, reference_date=date(2026, 12, 9))
    assert result["streak_days"] == 3
    assert result["progress_days"] == 3
    assert result["eligible_for_review"] is True
    assert result["fever_count"] == 0


def test_missing_readings_never_count_and_break_streak():
    readings = [
        # Day 1: complete (3/3)
        {"reading_date": "2026-12-07", "reading_slot": "morning", "temperature_celsius": 36.7},
        {"reading_date": "2026-12-07", "reading_slot": "afternoon", "temperature_celsius": 36.8},
        {"reading_date": "2026-12-07", "reading_slot": "evening", "temperature_celsius": 36.6},
        # Day 2: missing evening slot (2/3) -> breaks streak
        {"reading_date": "2026-12-08", "reading_slot": "morning", "temperature_celsius": 36.5},
        {"reading_date": "2026-12-08", "reading_slot": "afternoon", "temperature_celsius": 36.7},
        # Day 3: complete (3/3) -> streak restarts at 1
        {"reading_date": "2026-12-09", "reading_slot": "morning", "temperature_celsius": 36.6},
        {"reading_date": "2026-12-09", "reading_slot": "afternoon", "temperature_celsius": 36.9},
        {"reading_date": "2026-12-09", "reading_slot": "evening", "temperature_celsius": 36.8},
    ]

    result = calculate_recovery_progress(readings, reference_date=date(2026, 12, 9))
    assert result["streak_days"] == 1
    assert result["eligible_for_review"] is False


def test_fever_recurrence_resets_recovery_streak():
    readings = []
    for day_str in ("2026-12-06", "2026-12-07", "2026-12-08"):
        for slot in ("morning", "afternoon", "evening"):
            readings.append(
                {
                    "reading_date": day_str,
                    "reading_slot": slot,
                    "temperature_celsius": 36.9,
                }
            )
    # Fever spike (>= 38.0 C) on Day 4 resets streak to 0
    readings.append(
        {
            "reading_date": "2026-12-09",
            "reading_slot": "morning",
            "temperature_celsius": 38.2,
        }
    )

    result = calculate_recovery_progress(readings, reference_date=date(2026, 12, 9))
    assert result["streak_days"] == 0
    assert result["eligible_for_review"] is False
    assert result["fever_count"] == 1
    assert result["last_fever_temp"] == 38.2


# ---------------------------------------------------------------------------
# 2. In-Memory Fake Supabase Client for Full API Workflow Verification
# ---------------------------------------------------------------------------


class _FakeQuery:
    def __init__(self, tables: dict[str, list[dict]], table_name: str):
        self.tables = tables
        self.table_name = table_name
        self._op = "select"
        self._payload = None
        self._filters: list[tuple[str, str, object]] = []
        self._order_by: tuple[str, bool] | None = None
        self._limit: int | None = None

    def select(self, *_args, **_kwargs):
        self._op = "select"
        return self

    def insert(self, payload):
        self._op = "insert"
        self._payload = payload
        return self

    def update(self, payload):
        self._op = "update"
        self._payload = payload
        return self

    def eq(self, col, val):
        self._filters.append(("eq", col, val))
        return self

    def neq(self, col, val):
        self._filters.append(("neq", col, val))
        return self

    def in_(self, col, vals):
        self._filters.append(("in", col, set(vals)))
        return self

    def order(self, col, desc: bool = False):
        self._order_by = (col, desc)
        return self

    def limit(self, n: int):
        self._limit = n
        return self

    def _matches(self, row: dict) -> bool:
        for kind, col, val in self._filters:
            rv = row.get(col)
            if kind == "eq" and str(rv) != str(val):
                return False
            if kind == "neq" and str(rv) == str(val):
                return False
            if kind == "in" and str(rv) not in val:
                return False
        return True

    def execute(self):
        rows = self.tables[self.table_name]
        if self._op == "insert":
            items = self._payload if isinstance(self._payload, list) else [self._payload]
            inserted = []
            for item in items:
                record = dict(item)
                record.setdefault("id", str(uuid.uuid4()))
                record.setdefault("created_at", "2026-12-09T08:00:00+00:00")
                record.setdefault("updated_at", "2026-12-09T08:00:00+00:00")
                if self.table_name == "patients":
                    record.setdefault("admission_date", "2026-12-07T08:00:00+00:00")
                if self.table_name == "temperature_readings":
                    record["is_fever"] = float(record["temperature_celsius"]) >= 38.0
                rows.append(record)
                inserted.append(record)
            return SimpleNamespace(data=inserted)

        if self._op == "update":
            updated = []
            for row in rows:
                if self._matches(row):
                    row.update(self._payload)
                    updated.append(dict(row))
            return SimpleNamespace(data=updated)

        matched = [dict(r) for r in rows if self._matches(r)]
        if self._order_by:
            col, desc = self._order_by
            matched.sort(key=lambda r: str(r.get(col) or ""), reverse=desc)
        if self._limit is not None:
            matched = matched[: self._limit]
        return SimpleNamespace(data=matched)


class _FakeSupabase:
    def __init__(self):
        self.tables = {
            "profiles": [
                {
                    "id": "admin-1",
                    "full_name": "Claire Bennett",
                    "email": "admin.demo@caretrack.local",
                    "role": "admin",
                    "department": "Operations",
                    "is_active": True,
                },
                {
                    "id": "nurse-1",
                    "full_name": "Elena Vance, RN",
                    "email": "nurse.demo@caretrack.local",
                    "role": "nurse",
                    "department": "General Medical Ward",
                    "is_active": True,
                },
                {
                    "id": "doctor-1",
                    "full_name": "Dr. Marcus Sterling",
                    "email": "doctor.demo@caretrack.local",
                    "role": "doctor",
                    "department": "Internal Medicine",
                    "is_active": True,
                },
            ],
            "beds": [
                {
                    "id": f"bed-{i}",
                    "bed_number": f"GM-{100 + i}",
                    "ward": "General Medical Ward",
                    "status": "available",
                    "updated_at": "2026-12-09T00:00:00+00:00",
                }
                for i in range(1, 75)
            ],
            "patients": [],
            "temperature_readings": [],
            "discharge_reviews": [],
            "notifications": [],
        }

    def table(self, name: str):
        return _FakeQuery(self.tables, name)


def test_complete_admin_nurse_recovery_workflow():
    fake_db = _FakeSupabase()
    active_user = {
        "user": AuthenticatedUser(
            id="admin-1",
            email="admin.demo@caretrack.local",
            full_name="Claire Bennett",
            role=StaffRole.ADMIN,
            department="Operations",
        )
    }

    app.dependency_overrides[get_current_user] = lambda: active_user["user"]
    try:
        with patch("app.services.db.get_supabase_admin_client", return_value=fake_db):
            # 1. Admin views all 74 beds
            beds_res = client.get("/api/v1/beds")
            assert beds_res.status_code == 200
            assert beds_res.json()["summary"]["total"] == 74
            assert beds_res.json()["summary"]["available"] == 74

            # 2. Admin registers patient without a bed first
            reg_res = client.post(
                "/api/v1/patients",
                json={
                    "mrn": "MRN-2026-100",
                    "full_name": "Jordan Rivera",
                    "date_of_birth": "1985-05-14",
                    "gender": "male",
                    "assigned_nurse_id": "nurse-1",
                    "assigned_doctor_id": "doctor-1",
                    "diagnosis": "Viral febrile illness",
                },
            )
            assert reg_res.status_code == 201
            patient_id = reg_res.json()["id"]

            # 3. Admin assigns patient to bed-1
            assign_res = client.post(
                f"/api/v1/patients/{patient_id}/assign-bed",
                json={"bed_id": "bed-1"},
            )
            assert assign_res.status_code == 200
            assert assign_res.json()["bed_number"] == "GM-101"

            # Verify bed counts updated
            beds_after = client.get("/api/v1/beds").json()
            assert beds_after["summary"]["occupied"] == 1
            assert beds_after["summary"]["available"] == 73

            # 4. Switch to Nurse role -> verify Nurse cannot register patients (403)
            active_user["user"] = AuthenticatedUser(
                id="nurse-1",
                email="nurse.demo@caretrack.local",
                full_name="Elena Vance, RN",
                role=StaffRole.NURSE,
                department="General Medical Ward",
            )
            forbidden_res = client.post(
                "/api/v1/patients",
                json={
                    "mrn": "MRN-FORBIDDEN",
                    "full_name": "Blocked User",
                    "date_of_birth": "1990-01-01",
                },
            )
            assert forbidden_res.status_code == 403

            # 5. Nurse records 3 consecutive days x 3 slots below 38.0 C
            for day_str in ("2026-12-07", "2026-12-08", "2026-12-09"):
                for slot in ("morning", "afternoon", "evening"):
                    rec_res = client.post(
                        "/api/v1/temperatures",
                        json={
                            "patient_id": patient_id,
                            "temperature_celsius": 36.7,
                            "reading_date": day_str,
                            "reading_slot": slot,
                            "measurement_site": "oral",
                            "notes": "Afebrile and stable",
                        },
                    )
                    assert rec_res.status_code == 201

            # 6. Duplicate scheduled reading is rejected with 409 Conflict
            dup_res = client.post(
                "/api/v1/temperatures",
                json={
                    "patient_id": patient_id,
                    "temperature_celsius": 36.8,
                    "reading_date": "2026-12-09",
                    "reading_slot": "morning",
                },
            )
            assert dup_res.status_code == 409
            assert dup_res.json()["error"]["code"] == "duplicate_scheduled_reading"

            # 7. Patient Detail shows 3/3 qualifying days & eligible for doctor review (NOT discharged)
            detail_res = client.get(f"/api/v1/patients/{patient_id}")
            assert detail_res.status_code == 200
            detail = detail_res.json()
            assert detail["status"] == "under_review"
            assert detail["recovery"]["streak_days"] == 3
            assert detail["recovery"]["eligible_for_review"] is True
            assert detail["discharge_review"]["status"] == "pending"
            assert len(detail["temperature_history"]) == 9
            assert detail["assigned_nurse_name"] == "Elena Vance, RN"
            assert detail["bed_number"] == "GM-101"
    finally:
        app.dependency_overrides.clear()

