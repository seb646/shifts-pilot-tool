"""SHIFTS ingest service: text extraction for the literature library.

Only reachable inside the Compose network; every endpoint except /health needs
`Authorization: Bearer $INGEST_TOKEN`. The app sends file bytes (not storage keys), so this
service needs no storage credentials.

  POST /extract/pdf   multipart `file`        → cleaned text blocks with pages and headings
  POST /extract/url   JSON {"url": "..."}     → the same, for a web page (or a PDF link)
"""

import hashlib
import logging
import os
import secrets

from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile, status
from pydantic import BaseModel

from .pdf import Extraction, ExtractionError, extract_pdf
from .web import extract_url

MAX_UPLOAD = 150 * 1024 * 1024

# pdfminer logs a warning for every malformed font descriptor; they don't affect the text.
logging.getLogger("pdfminer").setLevel(logging.ERROR)

app = FastAPI(title="SHIFTS ingest", version="0.4.0")


def require_token(authorization: str | None = Header(default=None)) -> None:
    expected = os.environ.get("INGEST_TOKEN", "")
    supplied = (authorization or "").removeprefix("Bearer ").strip()
    if not expected or not secrets.compare_digest(supplied, expected):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or missing token")


class UrlRequest(BaseModel):
    url: str


def _response(extraction: Extraction, **extra: object) -> dict[str, object]:
    text = "\n".join(b.text for b in extraction.blocks)
    return {
        "title": extraction.title,
        "pageCount": extraction.page_count,
        "textHash": hashlib.sha256(" ".join(text.split()).lower().encode()).hexdigest(),
        "stats": extraction.stats,
        "blocks": [
            {"text": b.text, "page": b.page, "heading": b.heading, "ocr": b.ocr}
            for b in extraction.blocks
        ],
        **extra,
    }


def _unprocessable(err: ExtractionError) -> HTTPException:
    # 422 with a readable reason: the app stores it on the document as the failure message.
    return HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(err))


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/version", dependencies=[Depends(require_token)])
def version() -> dict[str, str]:
    return {"service": "shifts-ingest", "version": app.version}


@app.post("/extract/pdf", dependencies=[Depends(require_token)])
def extract_pdf_endpoint(file: UploadFile = File(...)) -> dict[str, object]:
    data = file.file.read(MAX_UPLOAD + 1)
    if len(data) > MAX_UPLOAD:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "The PDF is larger than 150 MB.")
    try:
        return _response(extract_pdf(data))
    except ExtractionError as err:
        raise _unprocessable(err) from err


@app.post("/extract/url", dependencies=[Depends(require_token)])
def extract_url_endpoint(body: UrlRequest) -> dict[str, object]:
    try:
        extraction, final_url = extract_url(body.url.strip())
    except ExtractionError as err:
        raise _unprocessable(err) from err
    return _response(extraction, finalUrl=final_url)
