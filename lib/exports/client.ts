import type { LessonPlan, Quiz, Assignment, PptOutline } from "@/lib/ai/schemas";

function requireOptimizerUrl(): string {
  const url = process.env.OPTIMIZER_SERVICE_URL;
  if (!url) {
    throw new Error(
      "OPTIMIZER_SERVICE_URL is not set — exports run through the same Python service as the optimizer (see optimizer-service/README.md)."
    );
  }
  return url;
}

async function postForBytes(path: string, body: unknown): Promise<{ bytes: Buffer; contentType: string }> {
  const apiKey = process.env.OPTIMIZER_API_KEY;
  if (!apiKey) {
    throw new Error("OPTIMIZER_API_KEY is not configured on the Next.js server.");
  }

  const response = await fetch(`${requireOptimizerUrl()}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Optimizer-Key": apiKey,
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`Export service returned ${response.status}: ${await response.text()}`);
  }
  const arrayBuffer = await response.arrayBuffer();
  return { bytes: Buffer.from(arrayBuffer), contentType: response.headers.get("content-type") ?? "application/octet-stream" };
}

export const exportLessonPlanPdf = (plan: LessonPlan) => postForBytes("/exports/pdf/lesson-plan", plan);
export const exportQuizPdf = (quiz: Quiz) => postForBytes("/exports/pdf/quiz", quiz);
export const exportAssignmentPdf = (assignment: Assignment) => postForBytes("/exports/pdf/assignment", assignment);
export const exportPptx = (outline: PptOutline) => postForBytes("/exports/pptx", outline);

export interface CirculationTimetableInput {
  sectionName: string;
  versionNumber: number;
  effectiveDate: string;
  entries: {
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    slotType: string;
    courseCode: string | null;
    courseName: string | null;
    facultyName: string | null;
    roomName: string | null;
  }[];
}

export const exportCirculationTimetablePdf = (data: CirculationTimetableInput) =>
  postForBytes("/exports/pdf/circulation-timetable", data);
