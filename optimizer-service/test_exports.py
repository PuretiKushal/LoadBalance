"""
Real verification: generate actual files, then reopen and parse them with
an independent library — proves the output is a genuinely valid document,
not just "some bytes that didn't crash the generator."
"""
from pypdf import PdfReader
from pptx import Presentation
import io

from exports.pdf import build_lesson_plan_pdf, build_quiz_pdf, build_assignment_pdf
from exports.pptx_builder import build_pptx


def assert_true(cond, msg):
    if not cond:
        raise AssertionError(f"FAILED: {msg}")
    print(f"  PASS: {msg}")


def test_lesson_plan_pdf():
    plan = {
        "title": "Database Normalization",
        "durationMinutes": 50,
        "objectives": ["Understand 1NF", "Understand 2NF", "Apply normalization to a schema"],
        "sections": [
            {"heading": "Introduction", "minutes": 10, "content": "Why normalization matters."},
            {"heading": "1NF and 2NF", "minutes": 30, "content": "Worked examples on a sample schema."},
            {"heading": "Wrap-up", "minutes": 10, "content": "Recap and Q&A."},
        ],
        "materialsNeeded": ["Whiteboard", "Sample ER diagram handout"],
    }
    pdf_bytes = build_lesson_plan_pdf(plan)
    assert_true(len(pdf_bytes) > 500, "lesson plan PDF is a non-trivial size")

    reader = PdfReader(io.BytesIO(pdf_bytes))
    assert_true(len(reader.pages) >= 1, "lesson plan PDF has at least one page")
    full_text = "".join(page.extract_text() for page in reader.pages)
    assert_true("Database Normalization" in full_text, "lesson plan PDF contains the actual title")
    assert_true("Understand 1NF" in full_text, "lesson plan PDF contains actual objective text")
    assert_true("Sample ER diagram handout" in full_text, "lesson plan PDF contains materials needed")


def test_quiz_pdf():
    quiz = {
        "title": "SQL Basics Quiz",
        "questions": [
            {"question": "What does SQL stand for?", "difficulty": "easy",
             "options": ["Structured Query Language", "Simple Question Logic", "System Query List"],
             "correctAnswerIndex": 0, "explanation": "SQL = Structured Query Language"},
        ],
    }
    pdf_bytes = build_quiz_pdf(quiz)
    reader = PdfReader(io.BytesIO(pdf_bytes))
    full_text = "".join(page.extract_text() for page in reader.pages)
    assert_true("What does SQL stand for" in full_text, "quiz PDF contains the actual question")
    assert_true("Structured Query Language" in full_text, "quiz PDF contains the actual answer options")
    assert_true("Answer Key" in full_text, "quiz PDF includes an answer key section")


def test_assignment_pdf():
    assignment = {
        "title": "SQL Normalization Assignment",
        "instructions": "Normalize the given schema to 3NF and justify each step.",
        "rubric": [
            {"criterion": "Correct 1NF transformation", "maxPoints": 25},
            {"criterion": "Correct 2NF transformation", "maxPoints": 25},
            {"criterion": "Written justification", "maxPoints": 50},
        ],
    }
    pdf_bytes = build_assignment_pdf(assignment)
    reader = PdfReader(io.BytesIO(pdf_bytes))
    full_text = "".join(page.extract_text() for page in reader.pages)
    assert_true("Normalize the given schema to 3NF" in full_text, "assignment PDF contains actual instructions")
    assert_true("Correct 1NF transformation" in full_text, "assignment PDF contains rubric criteria")
    assert_true("25" in full_text, "assignment PDF contains point values")


def test_pptx():
    outline = {
        "title": "Database Normalization",
        "slides": [
            {"title": "What is Normalization?", "bullets": ["Reduces redundancy", "Improves integrity"]},
            {"title": "1NF", "bullets": ["Atomic values only", "No repeating groups"]},
        ],
    }
    pptx_bytes = build_pptx(outline)
    assert_true(len(pptx_bytes) > 500, "pptx file is a non-trivial size")

    prs = Presentation(io.BytesIO(pptx_bytes))
    assert_true(len(prs.slides) == 3, f"pptx has title slide + 2 content slides (got {len(prs.slides)})")

    title_slide_text = prs.slides[0].shapes.title.text
    assert_true(title_slide_text == "Database Normalization", "title slide has the actual title")

    second_slide_text = prs.slides[1].shapes.title.text
    assert_true(second_slide_text == "What is Normalization?", "first content slide has correct title")

    body_text = prs.slides[1].placeholders[1].text_frame.text
    assert_true("Reduces redundancy" in body_text, "first content slide contains actual bullet text")
    assert_true("Improves integrity" in body_text, "first content slide contains second bullet")


if __name__ == "__main__":
    test_lesson_plan_pdf()
    test_quiz_pdf()
    test_assignment_pdf()
    test_pptx()
    print("\nAll export tests passed — files are real, parseable, and contain the actual content.")
