"""Seed all 74 CareTrack hospital beds into Supabase public.beds.

Run from backend/:
    .venv\\Scripts\\python.exe scripts/seed_hospital_beds.py
"""

import os
import sys
from pathlib import Path

from dotenv import load_dotenv
from supabase import create_client

WARD_SPEC = [
    ("GM", 100, "General Medical Ward", 24),
    ("SR", 200, "Surgical Recovery Ward", 20),
    ("ID", 300, "Infectious Disease Isolation", 16),
    ("ICU", 400, "Intensive Care Step-Down", 14),
]


def build_bed_rows() -> list[dict]:
    rows = []
    for prefix, base_num, ward, count in WARD_SPEC:
        for i in range(1, count + 1):
            rows.append(
                {
                    "bed_number": f"{prefix}-{base_num + i}",
                    "ward": ward,
                    "status": "available",
                }
            )
    return rows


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
    beds = build_bed_rows()

    client.table("beds").upsert(
        beds,
        on_conflict="bed_number",
        ignore_duplicates=True,
    ).execute()

    res = client.table("beds").select("id", count="exact").execute()
    print(f"Seed complete. Total beds in public.beds: {res.count}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

