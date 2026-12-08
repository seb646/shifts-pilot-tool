"""Readable-text extraction for web pages.

Pages are fetched once, with redirects followed by hand so every hop can be checked: the
service sits inside the Compose network, so it must never fetch internal addresses (the
database, object storage, cloud metadata). A URL that returns a PDF goes through the PDF
extractor instead.
"""

from __future__ import annotations

import ipaddress
import re
import socket
from urllib.parse import urljoin, urlparse

import httpx
import trafilatura

from .pdf import Block, Extraction, ExtractionError, clean_text, extract_pdf

MAX_BYTES = 25 * 1024 * 1024
MAX_REDIRECTS = 5
TIMEOUT = httpx.Timeout(20.0, connect=10.0)
USER_AGENT = "SHIFTS-Tool-Library/1.0 (literature library; University of Toronto research project)"


def _check_host(url: str) -> None:
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ExtractionError("Only http and https links can be fetched.")
    try:
        infos = socket.getaddrinfo(parsed.hostname, parsed.port or 443, proto=socket.IPPROTO_TCP)
    except socket.gaierror as err:
        raise ExtractionError(f"The site {parsed.hostname} could not be found.") from err
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if not ip.is_global:
            raise ExtractionError("That link points to a private or internal address.")


def fetch(url: str) -> tuple[bytes, str, str]:
    """Returns (body, content type, final URL)."""
    current = url
    with httpx.Client(timeout=TIMEOUT, headers={"User-Agent": USER_AGENT}) as client:
        for _ in range(MAX_REDIRECTS + 1):
            _check_host(current)
            with client.stream("GET", current, follow_redirects=False) as response:
                if response.is_redirect:
                    current = urljoin(current, response.headers.get("location", ""))
                    continue
                if response.status_code >= 400:
                    raise ExtractionError(
                        f"The site returned HTTP {response.status_code}. If it blocks automated "
                        "access, save the page as a PDF and upload that instead."
                    )
                body = bytearray()
                for part in response.iter_bytes():
                    body += part
                    if len(body) > MAX_BYTES:
                        raise ExtractionError("The page is larger than 25 MB.")
                return bytes(body), response.headers.get("content-type", ""), current
    raise ExtractionError("Too many redirects.")


def extract_html(html: str, url: str | None = None) -> Extraction:
    markdown = trafilatura.extract(
        html,
        url=url,
        output_format="markdown",
        include_tables=True,
        include_links=False,
        include_comments=False,
        favor_precision=True,
    )
    meta = trafilatura.extract_metadata(html, default_url=url)
    title = clean_text(meta.title) if meta and meta.title else None
    if not markdown or len(markdown) < 200:
        raise ExtractionError(
            "No readable article text was found on the page (it may need JavaScript). "
            "Save the page as a PDF and upload that instead."
        )
    blocks: list[Block] = []
    heading: str | None = title
    for part in re.split(r"\n\s*\n", markdown):
        part = part.strip()
        if not part:
            continue
        match = re.match(r"^#{1,6}\s+(.*)", part)
        if match and "\n" not in part:
            heading = clean_text(match.group(1))
            continue
        text = clean_text(re.sub(r"\s*\n\s*", " ", re.sub(r"^[-*]\s+", "", part, flags=re.M)))
        if text:
            blocks.append(Block(text=text, page=1, heading=heading))
    return Extraction(blocks=blocks, page_count=1, title=title, stats={"blocks": len(blocks)})


def extract_url(url: str) -> tuple[Extraction, str]:
    """Returns the extraction and the final URL after redirects."""
    body, content_type, final_url = fetch(url)
    if "pdf" in content_type.lower() or body.startswith(b"%PDF"):
        return extract_pdf(body), final_url
    if "html" not in content_type.lower() and not body.lstrip()[:15].lower().startswith(
        (b"<!doctype", b"<html")
    ):
        raise ExtractionError(f"The link returned {content_type or 'unknown content'}, not a web page.")
    return extract_html(body.decode("utf-8", errors="replace"), final_url), final_url
