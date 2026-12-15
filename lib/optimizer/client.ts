/**
 * Talks to the optimizer-service (Python/FastAPI/OR-Tools) over HTTP.
 * This is the ONLY file in the Next.js app that knows the optimizer exists
 * as a separate service — everything else calls runSimulation() and
 * doesn't care where the actual solving happens.
 */

export interface OptimizeCourseRequirement {
  section_id: string;
  course_id: string;
  sessions_per_week: number;
  hours_per_session: number;
  qualified_faculty_ids: string[];
}

export interface OptimizeFacultyLimit {
  faculty_id: string;
  weekly_hours_cap: number;
}

export interface OptimizeExistingAssignment {
  section_id: string;
  course_id: string;
  time_slot_id: string;
  faculty_id: string;
}

export interface OptimizeRequestBody {
  time_slot_ids: string[];
  requirements: OptimizeCourseRequirement[];
  faculty_limits: OptimizeFacultyLimit[];
  current_assignments: OptimizeExistingAssignment[];
  unavailable: Record<string, string[]>;
  allow_cap_exception: boolean;
}

export interface OptimizeResponseBody {
  status: "optimal" | "feasible" | "infeasible" | "unknown" | "model_invalid";
  assignments: {
    section_id: string;
    course_id: string;
    time_slot_id: string;
    faculty_id: string;
    changed_from_current: boolean;
  }[];
  changes_count: number;
  faculty_hours: Record<string, number>;
  exceptions: Record<string, number>;
}

export async function callOptimizer(body: OptimizeRequestBody): Promise<OptimizeResponseBody> {
  const url = process.env.OPTIMIZER_SERVICE_URL;
  if (!url) {
    throw new Error(
      "OPTIMIZER_SERVICE_URL is not set — the optimizer service needs to be deployed (see optimizer-service/README.md) and its URL added to the Next.js app's environment variables."
    );
  }

  const apiKey = process.env.OPTIMIZER_API_KEY;
  if (!apiKey) {
    throw new Error("OPTIMIZER_API_KEY is not configured on the Next.js server.");
  }

  const response = await fetch(`${url}/optimize`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Optimizer-Key": apiKey,
    },
    body: JSON.stringify(body),
    // Optimization can legitimately take a few seconds on a real timetable —
    // don't let Next.js's default fetch caching get in the way of a fresh solve.
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Optimizer service returned ${response.status}: ${await response.text()}`);
  }

  return response.json();
}
