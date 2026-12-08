"""Builds small synthetic PDFs, so tests never depend on the (copyrighted) library files."""

import io

import pytest
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas

WIDTH, HEIGHT = letter
BODY = (
    "Inclusive research teams recruit broadly and share opportunities openly. "
    "Researchers who post positions widely reach applicants from many backgrounds, and "
    "structured interviews reduce the influence of bias on hiring decisions. "
)


def _rotate(text: str, n: int) -> str:
    """The same sentence in a different word order, so pages don't share identical lines."""
    words = text.split()
    n %= len(words)
    return " ".join(words[n:] + words[:n])


def _wrap(text: str, width: int) -> list[str]:
    words, lines, line = text.split(), [], ""
    for word in words:
        if len(line) + len(word) + 1 > width:
            lines.append(line)
            line = word
        else:
            line = f"{line} {word}".strip()
    return [*lines, line] if line else lines


def _column(c: canvas.Canvas, x: float, y: float, text: str, width_chars: int = 48) -> float:
    for line in _wrap(text, width_chars):
        c.drawString(x, y, line)
        y -= 12
    return y


@pytest.fixture
def two_column_pdf() -> bytes:
    """Three pages: running header and page numbers, two columns, then references."""
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=letter)
    for page in range(1, 4):
        c.setFont("Helvetica", 8)
        c.drawString(72, HEIGHT - 40, "Journal of Inclusive Research 12 (2024) 1-20")
        c.drawCentredString(WIDTH / 2, 30, str(page))
        if page == 1:
            c.setFont("Helvetica-Bold", 18)
            c.drawString(72, HEIGHT - 90, "Recruiting for an inclusive lab")
        c.setFont("Helvetica-Bold", 11)
        c.drawString(72, HEIGHT - 130, f"{page}. Left column section")
        c.setFont("Helvetica", 10)
        body = " ".join(_rotate(BODY, page + k) for k in range(3))
        _column(c, 72, HEIGHT - 150, f"LEFTSTART{page} " + body + f" LEFTEND{page}.")
        c.setFont("Helvetica-Bold", 11)
        c.drawString(320, HEIGHT - 130, f"{page}.1 Right column section")
        c.setFont("Helvetica", 10)
        body = " ".join(_rotate(BODY, page + k + 5) for k in range(3))
        _column(c, 320, HEIGHT - 150, f"RIGHTSTART{page} " + body + f" RIGHTEND{page}.")
        if page == 3:
            c.setFont("Helvetica-Bold", 11)
            c.drawString(72, 300, "Acknowledgements")
            c.setFont("Helvetica", 10)
            c.drawString(72, 285, "We thank FUNDERNAME for support.")
            c.setFont("Helvetica-Bold", 11)
            c.drawString(72, 250, "References")
            c.setFont("Helvetica", 10)
            y = 235
            for i in range(6):
                c.drawString(72, y, f"Author{i}, A. B., & Other, C. (201{i}). Title of work {i}. J. Res., 4(2), 1-9.")
                y -= 12
        c.showPage()
    c.save()
    return buf.getvalue()


@pytest.fixture
def scanned_pdf() -> bytes:
    """One page that is only an image of text, so it needs OCR."""
    from PIL import Image, ImageDraw, ImageFont

    image = Image.new("RGB", (1700, 900), "white")
    draw = ImageDraw.Draw(image)
    try:
        font = ImageFont.truetype("DejaVuSans.ttf", 48)
    except OSError:
        font = ImageFont.load_default(size=48)
    draw.text((60, 120), "Inclusive hiring practices matter", fill="black", font=font)
    draw.text((60, 260), "for research teams everywhere and", fill="black", font=font)
    draw.text((60, 400), "structured interviews reduce the effect", fill="black", font=font)
    draw.text((60, 540), "of bias when hiring new trainees and", fill="black", font=font)
    draw.text((60, 680), "staff into a laboratory or group.", fill="black", font=font)
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=letter)
    img = io.BytesIO()
    image.save(img, format="PNG")
    img.seek(0)
    from reportlab.lib.utils import ImageReader

    c.drawImage(ImageReader(img), 36, HEIGHT - 300, width=WIDTH - 72, height=(WIDTH - 72) * 900 / 1700)
    c.showPage()
    c.save()
    return buf.getvalue()
