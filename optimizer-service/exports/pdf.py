"""
Real PDF generation via ReportLab — spec section 12/16: "ReportLab
generates real downloadable PDFs for lesson plans, quizzes, and
assignments." Takes the same validated JSON shapes the Next.js app's Zod
schemas already checked (lib/ai/schemas.ts) — this module trusts its
input's shape and focuses purely on rendering.
"""

import io
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import cm
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, ListFlowable, ListItem, Table, TableStyle
from reportlab.lib import colors


def _base_doc(buffer: io.BytesIO) -> SimpleDocTemplate:
    return SimpleDocTemplate(
        buffer, pagesize=A4,
        topMargin=2 * cm, bottomMargin=2 * cm, leftMargin=2 * cm, rightMargin=2 * cm,
    )


def _styles():
    styles = getSampleStyleSheet()
    styles.add(ParagraphStyle(name="SectionHeading", fontSize=13, spaceBefore=14, spaceAfter=6, fontName="Helvetica-Bold"))
    return styles


def build_lesson_plan_pdf(plan: dict) -> bytes:
    buffer = io.BytesIO()
    doc = _base_doc(buffer)
    styles = _styles()
    story = [
        Paragraph(plan["title"], styles["Title"]),
        Paragraph(f"Duration: {plan['durationMinutes']} minutes", styles["Normal"]),
        Spacer(1, 12),
        Paragraph("Objectives", styles["SectionHeading"]),
        ListFlowable([ListItem(Paragraph(o, styles["Normal"])) for o in plan["objectives"]], bulletType="bullet"),
    ]
    for section in plan["sections"]:
        story.append(Paragraph(f"{section['heading']} ({section['minutes']} min)", styles["SectionHeading"]))
        story.append(Paragraph(section["content"], styles["Normal"]))
    if plan.get("materialsNeeded"):
        story.append(Paragraph("Materials Needed", styles["SectionHeading"]))
        story.append(ListFlowable([ListItem(Paragraph(m, styles["Normal"])) for m in plan["materialsNeeded"]], bulletType="bullet"))
    doc.build(story)
    return buffer.getvalue()


def build_quiz_pdf(quiz: dict) -> bytes:
    buffer = io.BytesIO()
    doc = _base_doc(buffer)
    styles = _styles()
    story = [Paragraph(quiz["title"], styles["Title"]), Spacer(1, 12)]
    for i, q in enumerate(quiz["questions"], start=1):
        story.append(Paragraph(f"{i}. {q['question']} <i>({q['difficulty']})</i>", styles["Normal"]))
        letters = "ABCDEFGH"
        options_text = [f"{letters[j]}. {opt}" for j, opt in enumerate(q["options"])]
        story.append(ListFlowable([ListItem(Paragraph(o, styles["Normal"])) for o in options_text], bulletType="bullet"))
        story.append(Spacer(1, 8))
    # Answer key on its own page — kept separate from the question list on
    # purpose, same reason a real printed quiz separates them.
    story.append(Paragraph("Answer Key", styles["SectionHeading"]))
    letters = "ABCDEFGH"
    for i, q in enumerate(quiz["questions"], start=1):
        answer_letter = letters[q["correctAnswerIndex"]]
        line = f"{i}. {answer_letter}"
        if q.get("explanation"):
            line += f" — {q['explanation']}"
        story.append(Paragraph(line, styles["Normal"]))
    doc.build(story)
    return buffer.getvalue()


def build_assignment_pdf(assignment: dict) -> bytes:
    buffer = io.BytesIO()
    doc = _base_doc(buffer)
    styles = _styles()
    story = [
        Paragraph(assignment["title"], styles["Title"]),
        Spacer(1, 12),
        Paragraph(assignment["instructions"], styles["Normal"]),
        Spacer(1, 16),
        Paragraph("Grading Rubric", styles["SectionHeading"]),
    ]
    table_data = [["Criterion", "Max Points"]] + [[r["criterion"], str(r["maxPoints"])] for r in assignment["rubric"]]
    table = Table(table_data, colWidths=[12 * cm, 3 * cm])
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#14110A")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("ALIGN", (1, 0), (1, -1), "CENTER"),
    ]))
    story.append(table)
    doc.build(story)
    return buffer.getvalue()


DAY_NAMES = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


def build_circulation_timetable_pdf(data: dict) -> bytes:
    """
    Spec section 7: 'Generate circulation copy: render the latest approved
    section timetable as a clean downloadable PDF suitable for
    WhatsApp/email/printing, with version and effective date.'
    """
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer, pagesize=landscape(A4),  # a weekly grid is wide, not tall
        topMargin=1.5 * cm, bottomMargin=1.5 * cm, leftMargin=1.2 * cm, rightMargin=1.2 * cm,
    )
    styles = _styles()

    story = [
        Paragraph(f"{data['sectionName']} — Weekly Timetable", styles["Title"]),
        Paragraph(
            f"Version {data['versionNumber']} · Effective {data['effectiveDate']}",
            styles["Normal"],
        ),
        Spacer(1, 10),
    ]

    # Build a day x time-slot grid from the flat entry list.
    entries = data["entries"]
    time_slots = sorted({(e["startTime"], e["endTime"]) for e in entries})
    days_present = sorted({e["dayOfWeek"] for e in entries}) or list(range(1, 7))

    lookup = {}
    for e in entries:
        lookup[(e["dayOfWeek"], e["startTime"])] = e

    header_row = ["Time"] + [DAY_NAMES[d] for d in days_present]
    table_data = [header_row]
    for start, end in time_slots:
        row = [f"{start}\n{end}"]
        for d in days_present:
            entry = lookup.get((d, start))
            if entry is None:
                row.append("")
            elif entry.get("slotType") == "break":
                row.append("Break")
            else:
                cell = entry.get("courseCode") or entry.get("courseName") or ""
                if entry.get("facultyName"):
                    cell += f"\n{entry['facultyName']}"
                if entry.get("roomName"):
                    cell += f"\n({entry['roomName']})"
                row.append(cell)
        table_data.append(row)

    col_width = (A4[1] - 2.4 * cm) / (len(days_present) + 1)
    table = Table(table_data, colWidths=[col_width] * (len(days_present) + 1), repeatRows=1)
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#14110A")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
        ("FONTSIZE", (0, 0), (-1, -1), 7.5),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
    ]))
    story.append(table)
    doc.build(story)
    return buffer.getvalue()
