import shutil

import pytest
from fastapi.testclient import TestClient

from app import web
from app.main import app
from app.pdf import ExtractionError, extract_pdf

client = TestClient(app)
AUTH = {"Authorization": "Bearer secret-token"}


@pytest.fixture(autouse=True)
def token(monkeypatch):
    monkeypatch.setenv("INGEST_TOKEN", "secret-token")


def test_health_is_public():
    assert client.get("/health").json() == {"status": "ok"}


def test_endpoints_require_token(monkeypatch, two_column_pdf):
    assert client.get("/version").status_code == 401
    assert client.get("/version", headers={"Authorization": "Bearer wrong"}).status_code == 401
    assert client.get("/version", headers=AUTH).status_code == 200
    files = {"file": ("a.pdf", two_column_pdf, "application/pdf")}
    assert client.post("/extract/pdf", files=files).status_code == 401
    assert client.post("/extract/url", json={"url": "https://example.org"}).status_code == 401


def test_unset_token_rejects_everything(monkeypatch):
    monkeypatch.delenv("INGEST_TOKEN", raising=False)
    assert client.get("/version", headers={"Authorization": "Bearer "}).status_code == 401


def test_two_column_reading_order_and_cleanup(two_column_pdf):
    result = extract_pdf(two_column_pdf)
    text = "\n".join(b.text for b in result.blocks)
    assert result.page_count == 3
    # Left column is read before the right column on every page.
    for page in (1, 2, 3):
        assert text.index(f"LEFTSTART{page}") < text.index(f"LEFTEND{page}")
        assert text.index(f"LEFTEND{page}") < text.index(f"RIGHTSTART{page}")
    # Running header, page numbers, acknowledgements and references are gone.
    assert "Journal of Inclusive Research" not in text
    assert "FUNDERNAME" not in text
    assert "Title of work" not in text
    assert not any(b.text.strip().isdigit() for b in result.blocks)
    # Each block keeps its page and section heading.
    right = next(b for b in result.blocks if "RIGHTSTART2" in b.text)
    assert right.page == 2
    assert right.heading == "2.1 Right column section"
    assert result.title == "Recruiting for an inclusive lab"


def test_pdf_endpoint_returns_blocks_and_hash(two_column_pdf):
    files = {"file": ("a.pdf", two_column_pdf, "application/pdf")}
    first = client.post("/extract/pdf", files=files, headers=AUTH).json()
    again = client.post("/extract/pdf", files=files, headers=AUTH).json()
    assert first["pageCount"] == 3
    assert first["blocks"][0].keys() == {"text", "page", "heading", "ocr"}
    assert len(first["textHash"]) == 64 and first["textHash"] == again["textHash"]


def test_not_a_pdf_is_a_readable_error():
    files = {"file": ("a.pdf", b"hello", "application/pdf")}
    response = client.post("/extract/pdf", files=files, headers=AUTH)
    assert response.status_code == 422
    assert response.json()["detail"] == "The file is not a PDF."


@pytest.mark.skipif(shutil.which("tesseract") is None, reason="tesseract not installed")
def test_scanned_page_goes_through_ocr(scanned_pdf):
    result = extract_pdf(scanned_pdf)
    text = " ".join(b.text for b in result.blocks).lower()
    assert result.stats["ocrPages"] == 1
    assert "inclusive hiring" in text
    assert all(b.ocr for b in result.blocks)


HTML = """<!doctype html><html><head><title>Guide to inclusive grants</title></head><body>
<nav>Home | About | Contact</nav>
<article><h1>Guide to inclusive grants</h1>
<p>Applicants should describe how equity, diversity and inclusion are considered in the
composition of the research team, in training plans, and in the research design itself.</p>
<h2>Research design</h2>
<p>Consider whether sex, gender and other identity factors are relevant to the research
question, and explain how the analysis will account for them when they are relevant.</p>
</article><footer>Copyright notice</footer></body></html>"""


def test_html_extraction_keeps_headings():
    result = web.extract_html(HTML, "https://example.org/guide")
    assert result.title == "Guide to inclusive grants"
    design = next(b for b in result.blocks if "sex, gender" in b.text)
    assert design.heading == "Research design"
    assert "Home | About" not in " ".join(b.text for b in result.blocks)


def test_url_endpoint_uses_fetched_page(monkeypatch):
    monkeypatch.setattr(web, "fetch", lambda url: (HTML.encode(), "text/html", url + "?final"))
    body = client.post("/extract/url", json={"url": "https://example.org/g"}, headers=AUTH).json()
    assert body["finalUrl"] == "https://example.org/g?final"
    assert any("training plans" in b["text"] for b in body["blocks"])


def test_url_pointing_to_pdf_uses_pdf_extractor(monkeypatch, two_column_pdf):
    monkeypatch.setattr(web, "fetch", lambda url: (two_column_pdf, "application/pdf", url))
    body = client.post("/extract/url", json={"url": "https://example.org/a.pdf"}, headers=AUTH)
    assert body.json()["pageCount"] == 3


@pytest.mark.parametrize(
    "url",
    ["http://127.0.0.1/", "http://localhost:9000/shifts", "http://169.254.169.254/latest", "ftp://x.org/a"],
)
def test_internal_and_non_http_urls_are_refused(url):
    with pytest.raises(ExtractionError):
        web._check_host(url)
