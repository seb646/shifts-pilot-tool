"""SHIFTS ingest service.

Phase 1: a stub with a health check and token auth, so the Compose stack is complete.
Phase 4 adds POST /extract/pdf and POST /extract/url (layout-aware PDF parsing, OCR fallback,
readable-text extraction for web pages).

Only reachable inside the Compose network; every endpoint except /health needs
`Authorization: Bearer $INGEST_TOKEN`.
"""

import os
import secrets

from fastapi import Depends, FastAPI, Header, HTTPException, status

app = FastAPI(title="SHIFTS ingest", version="0.1.0")


def require_token(authorization: str | None = Header(default=None)) -> None:
    expected = os.environ.get("INGEST_TOKEN", "")
    supplied = (authorization or "").removeprefix("Bearer ").strip()
    if not expected or not secrets.compare_digest(supplied, expected):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or missing token")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/version", dependencies=[Depends(require_token)])
def version() -> dict[str, str]:
    return {"service": "shifts-ingest", "version": app.version, "phase": "stub"}
