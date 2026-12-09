from fastapi import APIRouter
from app.routes import analytics, auth, beds, discharge, patients, temperatures

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(beds.router)
api_router.include_router(patients.router)
api_router.include_router(temperatures.router)
api_router.include_router(discharge.router)
api_router.include_router(analytics.router)
