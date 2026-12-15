"""
LoadBalance optimizer service — the one Python piece of the stack, existing
solely because OR-Tools CP-SAT has no good equivalent elsewhere. Called by
the Next.js app over HTTPS; never talked to directly by the browser.
"""

import hmac
import os

from fastapi import FastAPI, Header, HTTPException, Depends
from fastapi.responses import Response
from pydantic import BaseModel, Field

from solver import (
    solve,
    OptimizeRequest,
    CourseRequirement,
    FacultyLimit,
    ExistingAssignment,
)
from exports.pdf import build_lesson_plan_pdf, build_quiz_pdf, build_assignment_pdf, build_circulation_timetable_pdf
from exports.pptx_builder import build_pptx

app = FastAPI(title="LoadBalance Optimizer")


@app.api_route("/", methods=["GET", "HEAD"])
def root_health():
    return {"status": "ok", "service": "loadbalance-optimizer"}


def require_optimizer_key(x_optimizer_key: str | None = Header(default=None)):
    expected = os.getenv("OPTIMIZER_API_KEY")
    if not expected:
        raise HTTPException(status_code=503, detail="Optimizer API key is not configured")
    if not x_optimizer_key or not hmac.compare_digest(x_optimizer_key, expected):
        raise HTTPException(status_code=401, detail="Unauthorized")


# ---------- request/response schemas (Pydantic, separate from the solver's
# plain dataclasses so the HTTP contract can evolve independently of the
# internal model) ----------

class CourseRequirementIn(BaseModel):
    section_id: str
    course_id: str
    sessions_per_week: int = Field(gt=0)
    hours_per_session: float = Field(gt=0)
    qualified_faculty_ids: list[str]


class FacultyLimitIn(BaseModel):
    faculty_id: str
    weekly_hours_cap: float = Field(gt=0)


class ExistingAssignmentIn(BaseModel):
    section_id: str
    course_id: str
    time_slot_id: str
    faculty_id: str


class OptimizeRequestIn(BaseModel):
    time_slot_ids: list[str]
    requirements: list[CourseRequirementIn]
    faculty_limits: list[FacultyLimitIn]
    current_assignments: list[ExistingAssignmentIn] = []
    unavailable: dict[str, list[str]] = {}
    allow_cap_exception: bool = False


class SessionAssignmentOut(BaseModel):
    section_id: str
    course_id: str
    time_slot_id: str
    faculty_id: str
    changed_from_current: bool


class OptimizeResponse(BaseModel):
    status: str
    assignments: list[SessionAssignmentOut]
    changes_count: int
    faculty_hours: dict[str, float]
    exceptions: dict[str, float]


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/optimize", response_model=OptimizeResponse)
def optimize(body: OptimizeRequestIn, _auth: None = Depends(require_optimizer_key)):
    req = OptimizeRequest(
        time_slot_ids=body.time_slot_ids,
        requirements=[
            CourseRequirement(
                section_id=r.section_id,
                course_id=r.course_id,
                sessions_per_week=r.sessions_per_week,
                hours_per_session=r.hours_per_session,
                qualified_faculty_ids=r.qualified_faculty_ids,
            )
            for r in body.requirements
        ],
        faculty_limits=[
            FacultyLimit(faculty_id=f.faculty_id, weekly_hours_cap=f.weekly_hours_cap)
            for f in body.faculty_limits
        ],
        current_assignments=[
            ExistingAssignment(
                section_id=a.section_id,
                course_id=a.course_id,
                time_slot_id=a.time_slot_id,
                faculty_id=a.faculty_id,
            )
            for a in body.current_assignments
        ],
        unavailable={fid: set(slots) for fid, slots in body.unavailable.items()},
        allow_cap_exception=body.allow_cap_exception,
    )

    try:
        result = solve(req)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    return OptimizeResponse(
        status=result.status,
        assignments=[
            SessionAssignmentOut(
                section_id=a.section_id,
                course_id=a.course_id,
                time_slot_id=a.time_slot_id,
                faculty_id=a.faculty_id,
                changed_from_current=a.changed_from_current,
            )
            for a in result.assignments
        ],
        changes_count=result.changes_count,
        faculty_hours=result.faculty_hours,
        exceptions=result.exceptions,
    )


# ---------- export schemas — mirror lib/ai/schemas.ts on the Next.js side.
# Independent validation here too (defense in depth): this service never
# trusts that whatever called it already checked the shape. ----------

class LessonPlanSectionIn(BaseModel):
    heading: str
    minutes: float = Field(gt=0)
    content: str


class LessonPlanIn(BaseModel):
    title: str
    durationMinutes: float = Field(gt=0)
    objectives: list[str] = Field(min_length=1)
    sections: list[LessonPlanSectionIn] = Field(min_length=1)
    materialsNeeded: list[str] = []


class QuizQuestionIn(BaseModel):
    question: str
    difficulty: str
    options: list[str] = Field(min_length=2, max_length=6)
    correctAnswerIndex: int = Field(ge=0)
    explanation: str | None = None


class QuizIn(BaseModel):
    title: str
    questions: list[QuizQuestionIn] = Field(min_length=1)


class RubricItemIn(BaseModel):
    criterion: str
    maxPoints: float = Field(gt=0)


class AssignmentIn(BaseModel):
    title: str
    instructions: str
    rubric: list[RubricItemIn] = Field(min_length=1)


class PptSlideIn(BaseModel):
    title: str
    bullets: list[str] = Field(min_length=1, max_length=8)


class PptOutlineIn(BaseModel):
    title: str
    slides: list[PptSlideIn] = Field(min_length=1, max_length=30)


@app.post("/exports/pdf/lesson-plan")
def export_lesson_plan_pdf(body: LessonPlanIn, _auth: None = Depends(require_optimizer_key)):
    pdf_bytes = build_lesson_plan_pdf(body.model_dump())
    return Response(content=pdf_bytes, media_type="application/pdf")


@app.post("/exports/pdf/quiz")
def export_quiz_pdf(body: QuizIn, _auth: None = Depends(require_optimizer_key)):
    pdf_bytes = build_quiz_pdf(body.model_dump())
    return Response(content=pdf_bytes, media_type="application/pdf")


@app.post("/exports/pdf/assignment")
def export_assignment_pdf(body: AssignmentIn, _auth: None = Depends(require_optimizer_key)):
    pdf_bytes = build_assignment_pdf(body.model_dump())
    return Response(content=pdf_bytes, media_type="application/pdf")


@app.post("/exports/pptx")
def export_pptx(body: PptOutlineIn, _auth: None = Depends(require_optimizer_key)):
    pptx_bytes = build_pptx(body.model_dump())
    return Response(
        content=pptx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
    )


class TimetableEntryIn(BaseModel):
    dayOfWeek: int
    startTime: str
    endTime: str
    slotType: str = "regular"
    courseCode: str | None = None
    courseName: str | None = None
    facultyName: str | None = None
    roomName: str | None = None


class CirculationTimetableIn(BaseModel):
    sectionName: str
    versionNumber: int
    effectiveDate: str
    entries: list[TimetableEntryIn]


@app.post("/exports/pdf/circulation-timetable")
def export_circulation_timetable_pdf(body: CirculationTimetableIn, _auth: None = Depends(require_optimizer_key)):
    pdf_bytes = build_circulation_timetable_pdf(body.model_dump())
    return Response(content=pdf_bytes, media_type="application/pdf")
