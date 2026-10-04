"""
Real PPTX generation via python-pptx — spec section 12: "FastAPI validates
the JSON and uses python-pptx to build a real downloadable .pptx file."
Takes the PptOutline shape already validated by Next.js's Zod schema
(lib/ai/schemas.ts::pptOutlineSchema) — trusts the shape, focuses on
rendering a clean, usable deck.
"""

import io
from pptx import Presentation
from pptx.util import Inches, Pt


def build_pptx(outline: dict) -> bytes:
    prs = Presentation()

    # Title slide
    title_layout = prs.slide_layouts[0]
    title_slide = prs.slides.add_slide(title_layout)
    title_slide.shapes.title.text = outline["title"]

    # One bulleted content slide per entry in `slides`
    bullet_layout = prs.slide_layouts[1]
    for slide_data in outline["slides"]:
        slide = prs.slides.add_slide(bullet_layout)
        slide.shapes.title.text = slide_data["title"]

        body = slide.placeholders[1].text_frame
        body.clear()
        for i, bullet in enumerate(slide_data["bullets"]):
            paragraph = body.paragraphs[0] if i == 0 else body.add_paragraph()
            paragraph.text = bullet
            paragraph.level = 0

    buffer = io.BytesIO()
    prs.save(buffer)
    return buffer.getvalue()
