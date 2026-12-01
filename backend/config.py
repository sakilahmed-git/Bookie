"""Central configuration (environment-driven)."""
from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = Path(os.getenv("BOOKIE_DATA_DIR", BASE_DIR / "data")).resolve()
UPLOAD_DIR = DATA_DIR / "uploads"
DB_PATH = Path(os.getenv("BOOKIE_DB_PATH", DATA_DIR / "bookie.db"))

MAX_UPLOAD_BYTES = int(os.getenv("BOOKIE_MAX_UPLOAD_MB", "25")) * 1024 * 1024
MAX_EXTRACTED_CHARS = int(os.getenv("BOOKIE_MAX_CHARS", "1500000"))
MAX_PDF_PAGES = int(os.getenv("BOOKIE_MAX_PDF_PAGES", "800"))
MAX_DOCX_UNCOMPRESSED = 200 * 1024 * 1024
NLP_SAMPLE_CHARS = int(os.getenv("BOOKIE_NLP_SAMPLE_CHARS", "600000"))
ALLOWED_EXTENSIONS = {".pdf", ".docx", ".txt", ".md"}

CORS_ORIGINS = [
    o.strip()
    for o in os.getenv("BOOKIE_CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
    if o.strip()
]

# Optional env defaults for the LLM; the Settings screen can override them.
ENV_LLM = {
    "api_key": os.getenv("BOOKIE_LLM_API_KEY", "").strip(),
    "base_url": os.getenv("BOOKIE_LLM_BASE_URL", "https://api.openai.com/v1").rstrip("/"),
    "model": os.getenv("BOOKIE_LLM_MODEL", "gpt-4o-mini"),
    "timeout": os.getenv("BOOKIE_LLM_TIMEOUT", "40"),
}

DATA_DIR.mkdir(parents=True, exist_ok=True)
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
