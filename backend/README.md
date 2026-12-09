# CareTrack Backend (FastAPI)

Modular Python FastAPI backend for the CareTrack hospital patient monitoring and discharge management platform.

## Directory Structure

```text
backend/
├── app/
│   ├── core/          # Settings, Supabase client, centralized exceptions
│   ├── models/        # Domain models (prepared for next stage)
│   ├── routes/        # Modular API v1 routers
│   ├── schemas/       # Pydantic request/response schemas
│   ├── services/      # Business logic layer (prepared for next stage)
│   └── main.py        # FastAPI app factory & health endpoint
├── .env.example
├── requirements.txt
└── README.md
```

## Local Setup

1. Create and activate a Python virtual environment:

   ```powershell
   cd backend
   python -m venv .venv
   .venv\Scripts\Activate.ps1
   ```

2. Install dependencies:

   ```powershell
   pip install -r requirements.txt
   ```

3. Configure environment variables:

   ```powershell
   Copy-Item .env.example .env
   ```

   Fill in `SUPABASE_URL`, `SUPABASE_KEY`, and `FRONTEND_URL` (defaults to `http://localhost:5173`).

4. Run the development server:

   ```powershell
   uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
   ```

## Endpoints

- Health Check: `GET http://localhost:8000/health`
- Swagger UI: `http://localhost:8000/docs`
- API Prefix: `/api/v1`
  - `/api/v1/auth/status`
  - `/api/v1/patients/status`
  - `/api/v1/temperatures/status`
  - `/api/v1/discharge/status`
  - `/api/v1/analytics/status`

