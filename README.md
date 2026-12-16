# LoadBalance

**A faculty workload management and timetable optimization platform for academic departments.**

LoadBalance helps academic departments organize faculty, courses, sections, and weekly schedules. It combines workload tracking, constraint-based timetable generation, schedule simulations, and request management in one application.

<p align="center">
  <a href="https://loadbalance-amber.vercel.app"><img src="https://img.shields.io/badge/Live%20App-Visit%20LoadBalance-0f766e?style=for-the-badge" alt="Live App"></a>
  <a href="https://loadbalance-amber.vercel.app/demo"><img src="https://img.shields.io/badge/Interactive%20Demo-Try%20Demo-2563eb?style=for-the-badge" alt="Interactive Demo"></a>
</p>

![CI](https://github.com/PuretiKushal/LoadBalance/actions/workflows/ci.yml/badge.svg)

## About the Project

Academic scheduling involves more than assigning courses to periods. Departments also need to account for faculty qualifications, availability, workload limits, timetable conflicts, and changes caused by leave or other requests.

LoadBalance brings these tasks together through role-based workflows for department heads, faculty members, and coordinators.

## Key Features

### 1. Department and Faculty Management
- Set up departments, sections, courses, time slots, and faculty records.
- Configure course requirements, faculty qualifications, and coordinator assignments.
- Import course and timetable data in bulk.

### 2. Faculty Workload Tracking
- Calculate weekly workload from the published timetable and assigned responsibilities.
- Compare faculty hours against designation-based workload limits.
- View department-level workload summaries and identify faculty who are approaching or exceeding their limits.

### 3. Constraint-Based Timetable Optimization
- Generate timetable proposals using Google OR-Tools CP-SAT.
- Enforce scheduling constraints such as faculty qualifications, faculty availability, section conflicts, and weekly workload caps.
- Prefer keeping existing faculty and time-slot assignments where possible, reducing unnecessary timetable changes.
- Handle mandatory-leave scenarios with clearly reported workload exceptions for review rather than silently exceeding limits.

### 4. Simulation and Approval
- Review proposed schedules against the current published plan.
- Compare timetable changes and faculty workload before and after a simulation.
- Allow authorized department heads to approve or reject proposals.
- Record decisions and protect concurrent approvals through atomic database operations.

### 5. Requests and Notifications
- Support faculty requests related to leave, workload, duty swaps, and timetable conflicts.
- Provide review workflows for department heads and coordinators.
- Keep users informed through in-app notifications and configured notification channels.

### 6. AI-Assisted Academic Tools
- Draft formal requests and assist with reviewing the impact of leave requests.
- Generate lesson plans, quizzes, assignments, and presentation outlines.
- AI-generated content is advisory; timetable feasibility is determined by the constraint-based optimizer.

### 7. Document Exports
- Export timetables and generated academic materials as PDF documents.
- Generate PowerPoint presentations from presentation outlines.

## How It Works

1. **Set up the department:** Add sections, courses, time slots, faculty, qualifications, and workload limits.
2. **Build a schedule:** Create a timetable proposal using the optimizer and the department's scheduling requirements.
3. **Simulate changes:** Review proposed assignments, timetable differences, workload changes, and any exceptions.
4. **Review and decide:** Authorized users approve or reject the proposal. Approved changes become the published plan.
5. **Manage ongoing requests:** Faculty can submit requests that are reviewed through the appropriate department workflow.

## Interactive Demo

Try the [LoadBalance interactive demo](https://loadbalance-amber.vercel.app/demo) to explore sample HOD, faculty, and coordinator workflows.

The demo uses local sample data and does not require an account. It does not connect to or modify the production database, and its state resets when the page is refreshed. It demonstrates selected application workflows rather than a live department workspace.

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | Next.js 16, React 19, TypeScript |
| Styling | Tailwind CSS |
| Authentication and database | Supabase Auth, PostgreSQL, Row Level Security |
| Backend API | Python, FastAPI |
| Timetable optimization | Google OR-Tools CP-SAT |
| AI integration | Groq API |
| Document generation | ReportLab, python-pptx |
| Deployment | Vercel (web application), Render (Python optimizer service) |

## Running Locally

### Requirements
- Node.js 22.x and npm
- Python 3.11
- A Supabase project for authenticated application workflows

### Web application

```bash
git clone https://github.com/PuretiKushal/LoadBalance.git
cd LoadBalance
npm ci
cp .env.example .env.local
```

Configure the environment variables in `.env.local`:

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase publishable/anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only Supabase service-role key |
| `OPTIMIZER_SERVICE_URL` | URL of the Python optimizer service |
| `OPTIMIZER_API_KEY` | Shared secret for requests to the optimizer |
| `GROQ_API_KEY` | Optional server-side key for AI-assisted features |

Start the web application:

```bash
npm run dev
```

### Python optimizer service

In a separate terminal:

```bash
cd optimizer-service
python -m venv .venv
```

Activate the virtual environment, install dependencies, and start the API:

```bash
# macOS / Linux
source .venv/bin/activate

# Windows PowerShell
.venv\\Scripts\\Activate.ps1

pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

Set `OPTIMIZER_API_KEY` in the optimizer service environment to the same secret used by the web application, and set `OPTIMIZER_SERVICE_URL=http://127.0.0.1:8000` in `.env.local`.

## Tests and CI

Run the web checks from the repository root:

```bash
npm run typecheck
npm run test:scheduling
npm run build
```

Run the optimizer tests from `optimizer-service/`:

```bash
python test_solver.py
python test_exports.py
python test_api_auth.py
```

The GitHub Actions workflow runs web and optimizer checks, dependency auditing, and PostgreSQL integration and concurrency tests for timetable decisions.

## Security

- Supabase Row Level Security and server-side role and department checks protect application data.
- Keep `SUPABASE_SERVICE_ROLE_KEY`, `OPTIMIZER_API_KEY`, and `GROQ_API_KEY` on the server. Never expose secret keys through `NEXT_PUBLIC_` variables.
- The optimizer API requires a shared key for optimization and export endpoints.
- Timetable decisions are validated and committed through database-side operations designed to handle competing requests safely.

## Hackathon

**HackMatrix 2026 — Vignan's Institute of Information Technology (VIIT)**

LoadBalance was developed as a competitive team project during HackMatrix 2026, organized at VIIT.

## Team Members

| Name | GitHub |
| --- | --- |
| Kushal Pureti | [@PuretiKushal](https://github.com/PuretiKushal) |
| Pilla Sai Mohit | [@mohitttt06](https://github.com/mohitttt06) |
| Siriki Taman | [@taman30](https://github.com/taman30) |
| P. Rohit Reddy | — |

---

Built to make academic workload planning and timetable management more structured and transparent.
