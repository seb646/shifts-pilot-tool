"""Layout-aware text extraction for academic PDFs.

The output is a list of text blocks (roughly paragraphs), each with its page number and the
heading of the section it sits in. The app turns these into chunks for retrieval.

What gets removed, because it hurts retrieval:
  * running headers and footers (lines repeated on many pages), page numbers, licence lines;
  * reference lists and bibliographies (otherwise a search matches citation entries);
  * back matter such as acknowledgements, funding and competing-interest statements;
  * very small text (superscripts, tiny footers).

Two-column pages are read column by column. Pages without a text layer go through OCR.
"""

from __future__ import annotations

import io
import re
import statistics
import unicodedata
from collections import Counter
from dataclasses import dataclass, field

from pdfminer.high_level import extract_pages
from pdfminer.layout import LAParams, LTChar, LTTextContainer, LTTextLine
from pdfminer.pdfparser import PDFSyntaxError

# Pages with less text than this are treated as having no text layer.
MIN_PAGE_CHARS = 25
# OCR is slow; a long fully scanned document is better re-supplied as a text PDF.
MAX_OCR_PAGES = 80
# A line repeated on this share of pages (and at least MIN_REPEAT pages) is boilerplate.
REPEAT_SHARE = 0.3
MIN_REPEAT = 3

REFERENCE_HEADINGS = re.compile(
    r"^(\d+(\.\d+)*\.?\s+)?(references?( cited| list| and notes)?|bibliography|works cited|"
    r"literature cited|cited literature|sources|reference)\s*:?$",
    re.I,
)
# Sections that say who funded or helped, not anything about inclusive research.
SKIP_HEADINGS = re.compile(
    r"^(\d+(\.\d+)*\.?\s+)?(acknowledge?ments?|funding( (information|sources?|statement))?|"
    r"financial (support|disclosure)|conflicts? of interests?( statement)?|competing interests?|"
    r"declarations?( of (competing )?interests?)?|disclosures?|author(s'|s’)? contributions?|"
    r"credit authorship contribution statement|contributors|data availability( statement)?|"
    r"availability of data and materials|ethics (approval|statement|declarations?)|"
    r"consent for publication|abbreviations|orcid|supplementary (material|information|data)|"
    r"supporting information|about the authors?|author biograph(y|ies)|notes on contributors|"
    r"publisher(['’]?s)? note|open access)\s*:?$",
    re.I,
)
RESUME_HEADINGS = re.compile(r"^(appendix|annex|chapter)\b", re.I)
PAGE_NUMBER = re.compile(r"^(page\s*)?[-–—\s]*\d{1,4}[-–—\s]*(of\s*\d{1,4})?$", re.I)
BOILERPLATE = re.compile(
    r"(creative ?commons|©|\(c\) \d{4}|all rights reserved|this is an open access article|"
    r"licensed under|downloaded from|received:? (\w+ )?\d|accepted:? (\w+ )?\d|published online|"
    r"to cite this article|advance access publication|"
    r"correspondence:|e-?mail:|\b[\w.+-]+@[\w-]+\.[\w.]+\b|https?://doi\.org/\S+$|^doi:)",
    re.I,
)
# "Smith JA," / "Fors A, Gyllensten H," — author names with initials, as in reference lists.
AUTHOR_INITIALS = re.compile(r"\b[A-Z][a-zA-Z'’\-]+,? (?:[A-Z]\.? ?){1,3}[,.:;]")
# "29. Bowleg L:" — the start of a numbered (Vancouver-style) reference.
NUMBERED_REFERENCE = re.compile(r"(?:^|\s)\d{1,3}\.?\s+[A-Z][a-zA-Z'’\-]+,? [A-Z]{1,3}[,.:]")
CITATION_MARKERS = re.compile(
    r"(\b(19|20)\d{2}[a-z]?\b|\bdoi\b|https?://|\bet al\.|\bvol\.|\bpp\.|\b[A-Z]\.\s?[A-Z]?\.?,|"
    r"\(\d+\):\d+|\d+\(\d+\)|;\s*\d+:)"
)


@dataclass
class Line:
    text: str
    page: int
    x0: float
    y0: float
    x1: float
    y1: float
    size: float
    bold: float  # share of characters in a bold face


@dataclass
class Block:
    text: str
    page: int
    heading: str | None = None
    kind: str = "text"  # "text" | "heading"
    ocr: bool = False


@dataclass
class Extraction:
    blocks: list[Block]
    page_count: int
    title: str | None = None
    stats: dict[str, int] = field(default_factory=dict)


class ExtractionError(Exception):
    """A readable reason the document couldn't be processed."""


def clean_text(text: str) -> str:
    text = unicodedata.normalize("NFKC", text)
    text = re.sub(r"\(cid:\d+\)", "", text)
    text = text.replace("­", "").replace("�", "")
    return re.sub(r"[ \t ]+", " ", text).strip()


def _norm_repeat(text: str) -> str:
    return re.sub(r"\d+", "#", re.sub(r"\s+", " ", text.lower())).strip()


def _is_bold(fontname: str) -> bool:
    name = fontname.lower()
    if any(s in name for s in ("bold", "black", "heavy", "semibold", "demi")):
        return True
    # Subset fonts often mark weight with a suffix: "AdvOTb83ee1dd.B", "Times-B", "Arial,B".
    return re.search(r"[.,-](b|bd|bol)$", name) is not None


def _read_lines(data: bytes) -> tuple[list[list[Line]], list[tuple[float, float]]]:
    """All text lines per page, plus each page's (width, height)."""
    pages: list[list[Line]] = []
    sizes: list[tuple[float, float]] = []
    laparams = LAParams(line_margin=0.4, char_margin=2.0, word_margin=0.1)
    for pageno, layout in enumerate(extract_pages(io.BytesIO(data), laparams=laparams), start=1):
        sizes.append((layout.width, layout.height))
        lines: list[Line] = []
        for element in layout:
            if not isinstance(element, LTTextContainer):
                continue
            for line in element:
                if not isinstance(line, LTTextLine):
                    continue
                chars = [c for c in line if isinstance(c, LTChar)]
                text = clean_text(line.get_text())
                if not text or not chars:
                    continue
                size = statistics.median(round(c.size, 1) for c in chars)
                bold = sum(1 for c in chars if _is_bold(c.fontname)) / len(chars)
                lines.append(Line(text, pageno, line.x0, line.y0, line.x1, line.y1, size, bold))
        pages.append(lines)
    return pages, sizes


def _body_size(pages: list[list[Line]]) -> float:
    weights: Counter[float] = Counter()
    for lines in pages:
        for ln in lines:
            weights[round(ln.size * 2) / 2] += len(ln.text)
    return weights.most_common(1)[0][0] if weights else 10.0


def _repeated_lines(pages: list[list[Line]], sizes: list[tuple[float, float]]) -> set[str]:
    """Normalized text of running headers, footers and other per-page boilerplate.

    Lines in the top or bottom margin count as running heads when they repeat on 30% of
    pages (at least 3). Elsewhere on the page only short lines repeated on half the pages
    (at least 4) count, such as journal download stamps.
    """
    n = len(pages)
    margin: Counter[str] = Counter()
    body: Counter[str] = Counter()
    for lines, (_, height) in zip(pages, sizes):
        seen_margin, seen_body = set(), set()
        for ln in lines:
            key = _norm_repeat(ln.text)
            if not key:
                continue
            if ln.y1 > height * 0.88 or ln.y0 < height * 0.1:
                seen_margin.add(key)
            elif len(key) < 80:
                seen_body.add(key)
        margin.update(seen_margin)
        body.update(seen_body)
    repeated = {k for k, c in margin.items() if c >= max(MIN_REPEAT, REPEAT_SHARE * n)}
    repeated |= {k for k, c in body.items() if c >= max(4, 0.5 * n)}
    return repeated


def _column_starts(lines: list[Line], width: float) -> list[float]:
    """Left edges of the text columns on a page (one entry for single-column pages)."""
    counts: Counter[int] = Counter()
    for ln in lines:
        if len(ln.text) >= 20:
            counts[int(ln.x0 // 6)] += 1
    threshold = max(4, len(lines) * 0.08)
    starts: list[float] = []
    for bucket in sorted(counts):
        if counts[bucket] < threshold:
            continue
        x = bucket * 6.0
        # Indented first lines sit a few points right of their column; columns are wide.
        if starts and x - starts[-1] < width * 0.2:
            continue
        starts.append(x)
    return starts or [0.0]


def _order_lines(lines: list[Line], width: float) -> list[Line]:
    """Reading order: column by column, top to bottom, on pages with any number of columns."""
    starts = _column_starts(lines, width)
    if len(starts) == 1:
        return sorted(lines, key=lambda ln: (-round(ln.y1, 0), ln.x0))

    def column(ln: Line) -> int:
        return max((i for i, x in enumerate(starts) if x <= ln.x0 + 8), default=0)

    def spans(ln: Line) -> bool:
        c = column(ln)
        return c + 1 < len(starts) and ln.x1 > starts[c + 1] + 8

    # Lines crossing a column gap (titles, wide tables) split the page into bands; each band
    # is read column by column.
    full = sorted((ln for ln in lines if spans(ln)), key=lambda ln: -ln.y1)
    rest = [ln for ln in lines if not spans(ln)]
    ordered: list[Line] = []
    top = float("inf")
    for cut in [*full, None]:
        bottom = cut.y1 if cut else float("-inf")
        band = [ln for ln in rest if bottom <= ln.y1 < top]
        for c in range(len(starts)):
            ordered += sorted((ln for ln in band if column(ln) == c), key=lambda ln: -ln.y1)
        if cut:
            ordered.append(cut)
            top = min(cut.y0, cut.y1)
    return ordered


def _is_heading(ln: Line, body: float) -> bool:
    text = ln.text
    words = len(text.split())
    if words == 0 or words > 18 or len(text) > 140:
        return False
    letters = sum(ch.isalpha() for ch in text)
    if text.endswith((",", ";")) or letters < 4 or letters / len(text) < 0.6:
        return False
    bigger = ln.size >= body * 1.15
    bold = ln.bold > 0.8 and not text.endswith(".")
    numbered = re.match(r"^\d+(\.\d+)*\.?\s+[A-Z]", text) is not None and ln.bold > 0.5
    caps = text.isupper() and words <= 8 and not text.endswith(".") and ln.size >= body * 0.95
    return bigger or bold or numbered or caps


def _join(prev: str, nxt: str) -> str:
    if re.search(r"[A-Za-z]-$", prev) and re.match(r"^[a-z]", nxt):
        return prev[:-1] + nxt
    return f"{prev} {nxt}"


# In-text citations, "(Israel et al., 2012; Wallerstein & Duran, 2010)", are body text.
IN_TEXT_CITATION = re.compile(r"\([^()]*(?:et al\.?|;|[A-Za-z],?\s+(?:19|20)\d{2})[^()]*\)")


def _citation_score(text: str) -> float:
    """Reference-list markers (years, DOIs, author initials, numbered entries) per 100 characters."""
    text = IN_TEXT_CITATION.sub(" ", text)
    markers = (
        len(CITATION_MARKERS.findall(text))
        + len(AUTHOR_INITIALS.findall(text))
        + 2 * len(NUMBERED_REFERENCE.findall(text))
    )
    return markers / (max(len(text), 150) / 100)


def _citation_like(text: str) -> bool:
    """True for a paragraph that reads like a list of references on its own."""
    return len(text) >= 150 and _citation_score(text) >= 2.2


def _reference_runs(blocks: list[Block]) -> set[int]:
    """Indexes of text blocks in runs of two or more that each look reference-like.

    Catches reference lists that have no recognizable heading. A single dense paragraph of
    body text (a methods section full of citations) isn't dropped unless it scores higher.
    """
    scores = [
        _citation_score(b.text) if b.kind == "text" and len(b.text) >= 60 else 0.0 for b in blocks
    ]
    drop: set[int] = set()
    i = 0
    while i < len(blocks):
        j = i
        while j < len(blocks) and scores[j] >= 1.5:
            j += 1
        if j - i >= 2:
            drop.update(range(i, j))
        i = max(j, i + 1)
    return drop


def _paragraphs(ordered: list[Line], body: float) -> list[Block]:
    blocks: list[Block] = []
    current: list[Line] = []
    last_heading: Line | None = None

    def flush() -> None:
        if current:
            text = current[0].text
            for ln in current[1:]:
                text = _join(text, ln.text)
            blocks.append(Block(text=text, page=current[0].page))
            current.clear()

    for ln in ordered:
        if _is_heading(ln, body):
            flush()
            prev = last_heading
            continues = (
                prev is not None
                and blocks
                and blocks[-1].kind == "heading"
                and prev.page == ln.page
                and abs(prev.size - ln.size) < 0.6
                and 0 <= prev.y0 - ln.y1 < (prev.y1 - prev.y0) * 1.0
                and abs(prev.x0 - ln.x0) < 150
            )
            if continues:
                # A heading wrapped onto a second line.
                blocks[-1].text = _join(blocks[-1].text, ln.text)
            else:
                blocks.append(Block(text=ln.text, page=ln.page, kind="heading"))
            last_heading = ln
            continue
        if current:
            prev = current[-1]
            height = max(prev.y1 - prev.y0, 1.0)
            gap = prev.y0 - ln.y1
            new_column = ln.y1 > prev.y1 + height  # jumped back up the page
            size_change = abs(ln.size - prev.size) > 1.0
            ends_sentence = prev.text.endswith((".", "?", "!", ":")) and gap > height * 0.6
            if gap > height * 1.2 or new_column or size_change or ends_sentence:
                flush()
        current.append(ln)
    flush()
    return blocks


def _ocr_page(data: bytes, index: int) -> str:
    import pypdfium2 as pdfium
    import pytesseract

    pdf = pdfium.PdfDocument(data)
    try:
        image = pdf[index].render(scale=200 / 72).to_pil()
    finally:
        pdf.close()
    return clean_text(pytesseract.image_to_string(image, lang="eng"))


def _guess_title(pages: list[list[Line]], body: float) -> str | None:
    if not pages or not pages[0]:
        return None
    biggest = max(ln.size for ln in pages[0])
    if biggest < body * 1.2:
        return None
    parts = [ln.text for ln in sorted(pages[0], key=lambda ln: -ln.y1) if ln.size == biggest]
    title = " ".join(parts)[:300]
    return title or None


def extract_pdf(data: bytes) -> Extraction:
    if not data.startswith(b"%PDF"):
        raise ExtractionError("The file is not a PDF.")
    try:
        pages, sizes = _read_lines(data)
    except PDFSyntaxError as err:
        raise ExtractionError(f"The PDF could not be read ({err}).") from err
    except Exception as err:  # pdfminer raises many types on damaged or encrypted files
        name = type(err).__name__
        if "Encrypt" in name or "Password" in name:
            raise ExtractionError("The PDF is password-protected.") from err
        raise ExtractionError(f"The PDF could not be read ({name}: {err}).") from err
    if not pages:
        raise ExtractionError("The PDF has no pages.")

    body = _body_size(pages)
    repeated = _repeated_lines(pages, sizes)
    stats: Counter[str] = Counter()
    blank = [
        i
        for i, lines in enumerate(pages)
        if sum(len(ln.text) for ln in lines if _norm_repeat(ln.text) not in repeated)
        < MIN_PAGE_CHARS
    ]
    if len(blank) > MAX_OCR_PAGES:
        raise ExtractionError(
            f"{len(blank)} pages have no text layer (more than {MAX_OCR_PAGES} to OCR). "
            "Upload a text-searchable PDF instead."
        )

    raw: list[Block] = []
    for i, (lines, (width, height)) in enumerate(zip(pages, sizes)):
        if i in blank:
            text = _ocr_page(data, i)
            stats["ocrPages"] += 1
            if len(text) >= MIN_PAGE_CHARS:
                raw += [
                    Block(text=p.replace("\n", " ").strip(), page=i + 1, ocr=True)
                    for p in re.split(r"\n\s*\n", text)
                    if p.strip()
                ]
            continue
        kept = []
        for ln in lines:
            key = _norm_repeat(ln.text)
            in_margin = ln.y1 > height * 0.92 or ln.y0 < height * 0.06
            if key in repeated:
                stats["repeatedLines"] += 1
            elif in_margin and PAGE_NUMBER.match(ln.text):
                stats["pageNumbers"] += 1
            elif re.fullmatch(r"(\S ){5,}\S?", ln.text):  # "j o u r n a l h o m e p a g e"
                stats["boilerplateLines"] += 1
            elif ln.size < body * 0.75:
                stats["smallLines"] += 1
            else:
                kept.append(ln)
        raw += _paragraphs(_order_lines(kept, width), body)

    # Boilerplate between two halves of a split paragraph would stop them rejoining.
    raw = [b for b in raw if not (b.kind == "text" and len(b.text) < 120 and BOILERPLATE.search(b.text))]
    blocks = _clean_sections(_rejoin(raw), stats)
    text_chars = sum(len(b.text) for b in blocks)
    if text_chars < 100:
        raise ExtractionError("No readable text was found in the PDF.")
    stats["blocks"] = len(blocks)
    return Extraction(
        blocks=blocks,
        page_count=len(pages),
        title=_guess_title(pages, body),
        stats=dict(stats),
    )


def _rejoin(raw: list[Block]) -> list[Block]:
    """Rejoin paragraphs split by a column or page break mid-sentence."""
    out: list[Block] = []
    for block in raw:
        prev = out[-1] if out else None
        if (
            prev is not None
            and prev.kind == "text"
            and block.kind == "text"
            and not prev.ocr
            and re.search(r"[a-z,\-]$", prev.text)
            and re.match(r"^[a-z]", block.text)
        ):
            prev.text = _join(prev.text, block.text)
            continue
        out.append(block)
    return out


def _clean_sections(raw: list[Block], stats: Counter[str]) -> list[Block]:
    """Drop reference lists and back matter; attach the current heading to each block."""
    total = len(raw)
    reference_runs = _reference_runs(raw)
    out: list[Block] = []
    heading: str | None = None
    skipping: str | None = None  # "references" | "backmatter"
    for index, block in enumerate(raw):
        text = block.text
        short = len(text.split()) <= 4
        looks_heading = block.kind == "heading" or (short and not text.endswith("."))
        if looks_heading and REFERENCE_HEADINGS.match(text) and index > total * 0.2:
            skipping = "references"
            stats["referenceSections"] += 1
            continue
        if looks_heading and SKIP_HEADINGS.match(text):
            skipping = "backmatter"
            stats["backMatterSections"] += 1
            continue
        if block.kind == "heading":
            if skipping == "references" and not (
                RESUME_HEADINGS.match(text) or not _citation_like(_peek(raw, index))
            ):
                stats["droppedBlocks"] += 1
                continue
            skipping = None
            heading = text
            continue
        if skipping:
            stats["droppedBlocks"] += 1
            continue
        if len(text) < 300 and BOILERPLATE.search(text):
            stats["boilerplateBlocks"] += 1
            continue
        if _citation_like(text) or index in reference_runs:
            stats["citationBlocks"] += 1
            continue
        if len(text) < 3:
            continue
        block.heading = heading
        out.append(block)
    return out


def _peek(raw: list[Block], index: int) -> str:
    """Text of the next few non-heading blocks after `index`."""
    texts = []
    for block in raw[index + 1 : index + 6]:
        if block.kind == "heading":
            break
        texts.append(block.text)
    return " ".join(texts)
