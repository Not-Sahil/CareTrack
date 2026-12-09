from unittest.mock import patch

from fastapi.testclient import TestClient

from app.core.security import AuthenticatedUser, StaffRole, get_current_user
from app.main import app
from tests.test_recovery_and_workflow import _FakeSupabase

client = TestClient(app)


def _setup_eligible_patient(fake_db: _FakeSupabase) -> tuple[str, str]:
    """Create a patient in bed-1 with 3 consecutive qualifying days."""
    admin_user = AuthenticatedUser(
        id="admin-1",
        email="admin.demo@caretrack.local",
        full_name="Claire Bennett",
        role=StaffRole.ADMIN,
        department="Operations",
    )
    nurse_user = AuthenticatedUser(
        id="nurse-1",
        email="nurse.demo@caretrack.local",
        full_name="Elena Vance, RN",
        role=StaffRole.NURSE,
        department="General Medical Ward",
    )

    current = {"user": admin_user}
    app.dependency_overrides[get_current_user] = lambda: current["user"]

    with patch("app.services.db.get_supabase_admin_client", return_value=fake_db):
        reg = client.post(
            "/api/v1/patients",
            json={
                "mrn": "MRN-STAGE4-001",
                "full_name": "Morgan Ellis",
                "date_of_birth": "1979-08-22",
                "gender": "female",
                "bed_id": "bed-1",
                "assigned_nurse_id": "nurse-1",
                "assigned_doctor_id": "doctor-1",
                "diagnosis": "Post-op observation",
            },
        )
        assert reg.status_code == 201
        patient_id = reg.json()["id"]

        current["user"] = nurse_user
        for day_str in ("2026-12-07", "2026-12-08", "2026-12-09"):
            for slot in ("morning", "afternoon", "evening"):
                r = client.post(
                    "/api/v1/temperatures",
                    json={
                        "patient_id": patient_id,
                        "temperature_celsius": 36.6,
                        "reading_date": day_str,
                        "reading_slot": slot,
                    },
                )
                assert r.status_code == 201

    return patient_id, "bed-1"


def test_doctor_only_rbac_for_discharge_actions():
    fake_db = _FakeSupabase()
    patient_id, _ = _setup_eligible_patient(fake_db)

    nurse_user = AuthenticatedUser(
        id="nurse-1",
        email="nurse.demo@caretrack.local",
        full_name="Elena Vance, RN",
        role=StaffRole.NURSE,
    )
    admin_user = AuthenticatedUser(
        id="admin-1",
        email="admin.demo@caretrack.local",
        full_name="Claire Bennett",
        role=StaffRole.ADMIN,
    )

    try:
        with patch("app.services.db.get_supabase_admin_client", return_value=fake_db):
            for non_doctor in (nurse_user, admin_user):
                app.dependency_overrides[get_current_user] = lambda u=non_doctor: u
                res_app = client.post(
                    f"/api/v1/discharge/{patient_id}/approve",
                    json={"clinical_notes": "Trying unauthorized approve"},
                )
                assert res_app.status_code == 403

                res_rej = client.post(
                    f"/api/v1/discharge/{patient_id}/reject",
                    json={"reason": "Trying unauthorized reject"},
                )
                assert res_rej.status_code == 403
    finally:
        app.dependency_overrides.clear()


def test_reject_requires_reason_and_returns_patient_to_admitted():
    fake_db = _FakeSupabase()
    patient_id, bed_id = _setup_eligible_patient(fake_db)

    doctor_user = AuthenticatedUser(
        id="doctor-1",
        email="doctor.demo@caretrack.local",
        full_name="Dr. Marcus Sterling",
        role=StaffRole.DOCTOR,
        department="Internal Medicine",
    )

    app.dependency_overrides[get_current_user] = lambda: doctor_user
    try:
        with patch("app.services.db.get_supabase_admin_client", return_value=fake_db):
            eligible = client.get("/api/v1/discharge/eligible").json()
            assert len(eligible) == 1
            assert eligible[0]["id"] == patient_id

            # Blank reason rejected with 422
            bad_rej = client.post(
                f"/api/v1/discharge/{patient_id}/reject",
                json={"reason": "   "},
            )
            assert bad_rej.status_code == 422

            # Valid rejection records reason and returns patient to admitted
            rej = client.post(
                f"/api/v1/discharge/{patient_id}/reject",
                json={"reason": "Mild tachycardia requires 24h additional monitoring."},
            )
            assert rej.status_code == 200
            body = rej.json()
            assert body["patient_status"] == "admitted"
            assert body["review_status"] == "rejected"
            assert body["reviewed_by"] == "doctor-1"
            assert "tachycardia" in body["clinical_notes"]

            # Bed remains occupied
            bed_row = next(b for b in fake_db.tables["beds"] if b["id"] == bed_id)
            assert bed_row["status"] == "occupied"

            # Patient removed from active pending review list until re-qualified
            eligible_after = client.get("/api/v1/discharge/eligible").json()
            assert len(eligible_after) == 0
    finally:
        app.dependency_overrides.clear()


def test_approve_discharge_frees_bed_notifies_admin_and_nurse_and_persists():
    fake_db = _FakeSupabase()
    patient_id, bed_id = _setup_eligible_patient(fake_db)

    doctor_user = AuthenticatedUser(
        id="doctor-1",
        email="doctor.demo@caretrack.local",
        full_name="Dr. Marcus Sterling",
        role=StaffRole.DOCTOR,
        department="Internal Medicine",
    )
    admin_user = AuthenticatedUser(
        id="admin-1",
        email="admin.demo@caretrack.local",
        full_name="Claire Bennett",
        role=StaffRole.ADMIN,
    )
    nurse_user = AuthenticatedUser(
        id="nurse-1",
        email="nurse.demo@caretrack.local",
        full_name="Elena Vance, RN",
        role=StaffRole.NURSE,
    )

    try:
        with patch("app.services.db.get_supabase_admin_client", return_value=fake_db):
            app.dependency_overrides[get_current_user] = lambda: doctor_user

            res = client.post(
                f"/api/v1/discharge/{patient_id}/approve",
                json={"clinical_notes": "Afebrile 72h, cleared for home care."},
            )
            assert res.status_code == 200
            body = res.json()
            assert body["patient_status"] == "discharged"
            assert body["bed_status"] == "available"
            assert body["review_status"] == "approved"
            assert body["reviewed_by"] == "doctor-1"
            assert body["discharged_at"] is not None
            assert body["notifications_sent"] == 2

            # Verify bed is available again and can be reused
            bed_row = next(b for b in fake_db.tables["beds"] if b["id"] == bed_id)
            assert bed_row["status"] == "available"

            # Verify Admin and Nurse both received discharge_approved notifications
            app.dependency_overrides[get_current_user] = lambda: admin_user
            admin_notifs = client.get("/api/v1/auth/notifications").json()
            assert any(
                n["type"] == "discharge_approved" and n["patient_id"] == patient_id
                for n in admin_notifs
            )

            app.dependency_overrides[get_current_user] = lambda: nurse_user
            nurse_notifs = client.get("/api/v1/auth/notifications").json()
            assert any(
                n["type"] == "discharge_approved" and n["patient_id"] == patient_id
                for n in nurse_notifs
            )

            # Verify freed bed can be assigned to a newly admitted patient
            app.dependency_overrides[get_current_user] = lambda: admin_user
            new_reg = client.post(
                "/api/v1/patients",
                json={
                    "mrn": "MRN-REUSE-001",
                    "full_name": "New Admission",
                    "date_of_birth": "1992-03-10",
                    "bed_id": bed_id,
                },
            )
            assert new_reg.status_code == 201
            assert new_reg.json()["bed_number"] == "GM-101"
    finally:
        app.dependency_overrides.clear()

