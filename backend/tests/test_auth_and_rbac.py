from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

from app.core.security import StaffRole
from app.main import app

client = TestClient(app)


def _mock_supabase_for_role(role: str, is_active: bool = True, user_id: str = "user-123"):
    mock_client = MagicMock()
    mock_client.auth.get_user.return_value = SimpleNamespace(
        user=SimpleNamespace(
            id=user_id,
            email=f"{role}.demo@caretrack.local",
            user_metadata={"full_name": f"Test {role.title()}", "role": role},
        )
    )
    mock_client.auth.sign_in_with_password.return_value = SimpleNamespace(
        session=SimpleNamespace(
            access_token="valid-jwt-token",
            refresh_token="valid-refresh-token",
            expires_in=3600,
        ),
        user=SimpleNamespace(
            id=user_id,
            email=f"{role}.demo@caretrack.local",
            user_metadata={"full_name": f"Test {role.title()}", "role": role},
        ),
    )
    table_chain = MagicMock()
    table_chain.select.return_value = table_chain
    table_chain.eq.return_value = table_chain
    table_chain.limit.return_value = table_chain
    table_chain.execute.return_value = SimpleNamespace(
        data=[
            {
                "id": user_id,
                "email": f"{role}.demo@caretrack.local",
                "full_name": f"Test {role.title()}",
                "role": role,
                "department": "Clinical Ops",
                "is_active": is_active,
            }
        ]
    )
    mock_client.table.return_value = table_chain
    return mock_client


def test_health_endpoint():
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["service"] == "CareTrack API"


def test_db_health_unconfigured():
    with patch("app.core.supabase.get_settings") as mock_settings:
        mock_settings.return_value = SimpleNamespace(is_supabase_configured=False)
        response = client.get("/api/v1/auth/db-health")
    assert response.status_code == 200
    body = response.json()
    assert body["configured"] is False
    assert body["connected"] is False


def test_login_validation_rejects_invalid_payload():
    response = client.post(
        "/api/v1/auth/login",
        json={"email": "not-an-email", "password": "123"},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"


def test_protected_routes_require_bearer_token():
    for path in [
        "/api/v1/auth/me",
        "/api/v1/patients/status",
        "/api/v1/temperatures/status",
        "/api/v1/discharge/status",
        "/api/v1/analytics/status",
        "/api/v1/analytics/admin-check",
    ]:
        response = client.get(path)
        assert response.status_code == 401, f"Expected 401 for {path}"


def test_nurse_role_authorization_matrix():
    mock_client = _mock_supabase_for_role(StaffRole.NURSE.value)
    headers = {"Authorization": "Bearer fake-nurse-jwt"}

    with (
        patch("app.core.security.get_settings") as mock_settings,
        patch("app.core.security.get_supabase_client", return_value=mock_client),
        patch("app.core.security.get_supabase_admin_client", return_value=mock_client),
    ):
        mock_settings.return_value = SimpleNamespace(is_supabase_configured=True)

        assert client.get("/api/v1/auth/me", headers=headers).status_code == 200
        assert client.get("/api/v1/patients/status", headers=headers).status_code == 200
        assert client.get("/api/v1/temperatures/status", headers=headers).status_code == 200
        assert client.get("/api/v1/discharge/status", headers=headers).status_code == 403
        assert client.get("/api/v1/analytics/status", headers=headers).status_code == 403
        assert client.get("/api/v1/analytics/admin-check", headers=headers).status_code == 403


def test_doctor_role_authorization_matrix():
    mock_client = _mock_supabase_for_role(StaffRole.DOCTOR.value)
    headers = {"Authorization": "Bearer fake-doctor-jwt"}

    with (
        patch("app.core.security.get_settings") as mock_settings,
        patch("app.core.security.get_supabase_client", return_value=mock_client),
        patch("app.core.security.get_supabase_admin_client", return_value=mock_client),
    ):
        mock_settings.return_value = SimpleNamespace(is_supabase_configured=True)

        assert client.get("/api/v1/patients/status", headers=headers).status_code == 200
        assert client.get("/api/v1/temperatures/status", headers=headers).status_code == 200
        assert client.get("/api/v1/discharge/status", headers=headers).status_code == 200
        assert client.get("/api/v1/analytics/status", headers=headers).status_code == 200
        assert client.get("/api/v1/analytics/admin-check", headers=headers).status_code == 403


def test_admin_role_authorization_matrix():
    mock_client = _mock_supabase_for_role(StaffRole.ADMIN.value)
    headers = {"Authorization": "Bearer fake-admin-jwt"}

    with (
        patch("app.core.security.get_settings") as mock_settings,
        patch("app.core.security.get_supabase_client", return_value=mock_client),
        patch("app.core.security.get_supabase_admin_client", return_value=mock_client),
    ):
        mock_settings.return_value = SimpleNamespace(is_supabase_configured=True)

        for path in [
            "/api/v1/auth/me",
            "/api/v1/patients/status",
            "/api/v1/temperatures/status",
            "/api/v1/discharge/status",
            "/api/v1/analytics/status",
            "/api/v1/analytics/admin-check",
        ]:
            assert client.get(path, headers=headers).status_code == 200


def test_inactive_staff_account_is_blocked():
    mock_client = _mock_supabase_for_role(StaffRole.DOCTOR.value, is_active=False)
    headers = {"Authorization": "Bearer inactive-jwt"}

    with (
        patch("app.core.security.get_settings") as mock_settings,
        patch("app.core.security.get_supabase_client", return_value=mock_client),
        patch("app.core.security.get_supabase_admin_client", return_value=mock_client),
    ):
        mock_settings.return_value = SimpleNamespace(is_supabase_configured=True)
        res = client.get("/api/v1/auth/me", headers=headers)
        assert res.status_code == 403
        assert res.json()["error"]["code"] == "account_inactive"


def test_login_and_logout_flow():
    mock_client = _mock_supabase_for_role(StaffRole.NURSE.value)

    with (
        patch("app.routes.auth.get_supabase_client", return_value=mock_client),
        patch("app.core.security.get_supabase_admin_client", return_value=mock_client),
        patch("app.core.security.get_supabase_client", return_value=mock_client),
        patch("app.core.security.get_settings") as mock_settings,
    ):
        mock_settings.return_value = SimpleNamespace(is_supabase_configured=True)

        login_res = client.post(
            "/api/v1/auth/login",
            json={
                "email": "nurse.demo@caretrack.local",
                "password": "CareTrack#Nurse2026",
            },
        )
        assert login_res.status_code == 200
        body = login_res.json()
        assert body["access_token"] == "valid-jwt-token"
        assert body["user"]["role"] == "nurse"

        logout_res = client.post(
            "/api/v1/auth/logout",
            headers={"Authorization": f"Bearer {body['access_token']}"},
        )
        assert logout_res.status_code == 200
        assert logout_res.json()["success"] is True

