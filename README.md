# CareTrack

Hospital Patient Monitoring and Discharge Management System.

## Overview

CareTrack is a clinical operations platform built for hospital teams across three primary roles:
- **Nurse**: Ward monitoring, temperature logging, and bedside task preparation.
- **Doctor**: Clinical stability review, temperature trend inspection, and discharge approvals.
- **Admin**: Hospital bed capacity tracking, staff directory management, and throughput analytics.

## Technology Stack

- **Frontend**: React (Vite), JavaScript (JSX), Tailwind CSS, React Router DOM, Axios, Lucide React, Recharts
- **Backend**: Python, FastAPI, Pydantic, Uvicorn, Supabase Python SDK
- **Database & Auth**: Supabase PostgreSQL with role-based access control
- **Deployment**: Vercel (Frontend), Render (Backend), GitHub (Version Control)

## Project Structure

```text
.
├── frontend/          # React + Vite JavaScript application
├── backend/           # Modular FastAPI service (/api/v1)
├── database/          # Supabase PostgreSQL schema placeholder
├── .gitignore
└── README.md
```

## Quick Start

### 1. Frontend Setup

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

Frontend runs at `http://localhost:5173`.

### 2. Backend Setup

```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

Backend runs at `http://localhost:8000` with interactive API docs at `http://localhost:8000/docs`.

## Environment Configuration

- `frontend/.env.example`: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_URL`
- `backend/.env.example`: `SUPABASE_URL`, `SUPABASE_KEY`, `FRONTEND_URL`

Never expose Supabase service-role credentials in frontend code.

