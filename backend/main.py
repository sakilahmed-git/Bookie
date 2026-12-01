"""Bookie API entrypoint."""
from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

import config
import db
from api import router
from api_exam import router as exam_router
from nlp import llm
from services import ingest


@asynccontextmanager
async def lifespan(_: FastAPI):
    db.init_db()
    # recover documents left "processing" by a crashed run
    db.execute("UPDATE documents SET status='failed', error='Processing was interrupted. Please re-upload.' WHERE status='processing'")
    ingest.get_engine()  # load spaCy once at startup
    yield


app = FastAPI(title="Bookie API", version="1.0.0",
              description="Document library, grounded study generation, tutoring and progress tracking.", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=config.CORS_ORIGINS, allow_credentials=False,
                   allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"], allow_headers=["Content-Type"])


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    return response


@app.exception_handler(Exception)
async def unhandled(_: Request, exc: Exception) -> JSONResponse:  # pragma: no cover
    return JSONResponse({"detail": "Something went wrong on the server."}, status_code=500)


app.include_router(router)
app.include_router(exam_router)


@app.get("/")
def root() -> dict[str, str]:
    return {"name": "Bookie", "status": "running", "docs": "/docs"}


@app.get("/health")
def health() -> dict[str, object]:
    eng = ingest.get_engine()
    return {"status": "healthy", "nlp": eng.status, "ai": llm.public_status()["mode"]}
