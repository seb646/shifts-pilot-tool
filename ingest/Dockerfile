FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.9 /uv /usr/local/bin/uv
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy
# OCR for scanned pages (English language data is included in tesseract-ocr).
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr \
  && rm -rf /var/lib/apt/lists/*
RUN useradd --system --uid 1001 ingest
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
# --chown: the service runs as a non-root user, and host files may be owner-only (600).
COPY --chown=ingest:ingest app ./app
USER ingest
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=3s --retries=5 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/health')"
# Extraction is CPU-bound; INGEST_WORKERS processes handle documents in parallel.
ENV INGEST_WORKERS=2
CMD ["sh", "-c", "exec /app/.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers ${INGEST_WORKERS}"]
