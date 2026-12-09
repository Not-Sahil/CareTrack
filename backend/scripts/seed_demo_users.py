"""Seed CareTrack demo staff accounts (Nurse, Doctor, Admin) in Supabase Auth.

Requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env.
Run from backend/:
    .venv\\Scripts\\python.exe scripts/seed_demo_users.py
"""

import os
import sys
from pathlib import Path

from dotenv import load_dotenv
from supabase import create_client

DEMO_USERS = [
    {
        "email": "nurse.demo@caretrack.local",
        "password": "CareTrack#Nurse2026",
        "full_name": "Elena Vance, RN",
        "role": "nurse",
        "department": "General Medical Ward",
    },
    {
        "email": "doctor.demo@caretrack.local",
        "password": "CareTrack#Doctor2026",
        "full_name": "Dr. Marcus Sterling",
        "role": "doctor",
        "department": "Internal Medicine",
    },
    {
        "email": "admin.demo@caretrack.local",
        "password": "CareTrack#Admin2026",
        "full_name": "Claire Bennett",
        "role": "admin",
        "department": "Hospital Operations",
    },
]


def main() -> int:
    backend_dir = Path(__file__).resolve().parent.parent
    load_dotenv(backend_dir / ".env")

    supabase_url = os.getenv("SUPABASE_URL", "").strip()
    service_role_key = (
        os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
        or os.getenv("SUPABASE_KEY", "").strip()
    )

    if not supabase_url or not service_role_key:
        print(
            "Error: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in backend/.env",
            file=sys.stderr,
        )
        return 1

    client = create_client(supabase_url, service_role_key)

    existing_response = client.auth.admin.list_users()
    existing_by_email = {
        user.email: user
        for user in (existing_response if isinstance(existing_response, list) else [])
        if getattr(user, "email", None)
    }

    for account in DEMO_USERS:
        email = account["email"]
        metadata = {
            "full_name": account["full_name"],
            "role": account["role"],
            "department": account["department"],
        }

        if email in existing_by_email:
            user = existing_by_email[email]
            client.auth.admin.update_user_by_id(
                user.id,
                {
                    "password": account["password"],
                    "email_confirm": True,
                    "user_metadata": metadata,
                },
            )
            user_id = user.id
            print(f"Updated demo user: {email} ({account['role']})")
        else:
            created = client.auth.admin.create_user(
                {
                    "email": email,
                    "password": account["password"],
                    "email_confirm": True,
                    "user_metadata": metadata,
                }
            )
            user_id = created.user.id
            print(f"Created demo user: {email} ({account['role']})")

        client.table("profiles").upsert(
            {
                "id": user_id,
                "email": email,
                "full_name": account["full_name"],
                "role": account["role"],
                "department": account["department"],
                "is_active": True,
            }
        ).execute()

    print("All demo accounts synchronized successfully.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

