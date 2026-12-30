from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1 import (
    admin,
    assessments,
    attendance,
    auth,
    batches,
    classroom,
    courses,
    dashboard,
    notices,
    notifications,
    routine,
    semesters,
    transcripts,
)
from app.core.config import get_settings


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        description="Multi-user 40/60 academic command center & enforcement engine.",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    prefix = settings.api_v1_prefix
    app.include_router(admin.router, prefix=prefix)
    app.include_router(auth.router, prefix=prefix)
    app.include_router(admin.router, prefix=prefix)
    app.include_router(batches.router, prefix=prefix)
    app.include_router(semesters.router, prefix=prefix)
    app.include_router(courses.router, prefix=prefix)
    app.include_router(routine.router, prefix=prefix)
    app.include_router(assessments.router, prefix=prefix)
    app.include_router(attendance.router, prefix=prefix)
    app.include_router(dashboard.router, prefix=prefix)
    app.include_router(transcripts.router, prefix=prefix)
    app.include_router(notices.router, prefix=prefix)
    app.include_router(classroom.router, prefix=prefix)
    app.include_router(notifications.router, prefix=prefix)

    @app.get("/health", tags=["system"])
    async def healthcheck():
        return {"status": "ok", "service": "unitracker-api"}

    return app


app = create_app()
