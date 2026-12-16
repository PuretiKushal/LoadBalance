# LoadBalance

**Faculty workload management and timetable optimization for academic departments.**

LoadBalance helps a department organize its academic structure, manage faculty workload, build conflict-aware timetables, and handle schedule-related requests in one place.

- **Live app:** https://loadbalance-amber.vercel.app
- **Interactive demo:** https://loadbalance-amber.vercel.app/demo
- **CI:** ![CI](https://github.com/PuretiKushal/LoadBalance/actions/workflows/ci.yml/badge.svg)

## What it does

- **Department setup:** manage sections, courses, time slots, faculty, teaching qualifications, and coordinator assignments.
- **Timetable management:** create and maintain schedules with department-scoped data.
- **Workload-aware optimization:** generate timetable proposals with Google OR-Tools CP-SAT, respecting faculty qualifications, availability, weekly workload limits, and scheduling constraints.
- **Requests and leave:** let faculty submit leave, workload, duty-swap, and schedule-conflict requests for review.
- **Review and approval:** let authorized department heads approve or reject timetable proposals. Decisions are committed atomically and recorded in the audit log.
- **AI assistance:** draft formal requests, review leave-request impact, and generate lesson plans, quizzes, assignments, and presentation outlines through a server-side Groq integration. AI suggestions are advisory; timetable feasibility is determined by the optimizer.
- **Exports:** generate timetable and academic-document exports through the Python service.

## Try the demo

Open the [interactive demo](https://loadbalance-amber.vercel.app/demo) to explore the application shell and sample HOD, faculty, and coordinator workflows.

The demo is intentionally self-contained: it uses local sample data, does not require an account or write to Supabase, and resets when the page is refreshed. It showcases the interface and selected workflows; it is not a live connected workspace.

## Tech stack

| Layer | Technology |
| --- | --- |
| Web application | Next.js 16, React 19, TypeScript |
| Styling | Tailwind CSS |
| Authentication and database | Supabase Auth, PostgreSQL, Row Level Security |
| Timetable optimization | Python, FastAPI, Google OR-Tools CP-SAT |
| Document exports | ReportLab, python-pptx |
| Deployment | Vercel (web app), separate Python optimizer service |

## Local development

### Requirements

- Node.js **22.x** and npm
- Python **3.11** for the optimizer service
- A Supabase project for authenticated application workflows

### 1. Configure the web app

~~~bash
git clone https://github.com/PuretiKushal/LoadBalance.git
cd LoadBalance
npm ci
cp .env.example .env.local
~~~

Fill in the values in .env.local:

| Variable | Purpose |
| --- | --- |
| NEXT_PUBLIC_SUPABASE_URL | Supabase project URL |
| NEXT_PUBLIC_SUPABASE_ANON_KEY | Supabase publishable/anon key |
| SUPABASE_SERVICE_ROLE_KEY | Server-only Supabase service-role key; never expose it to the browser |
| OPTIMIZER_SERVICE_URL | Base URL of the Python optimizer service |
| OPTIMIZER_API_KEY | Shared secret used by the web app to authenticate with the optimizer |
| GROQ_API_KEY | Optional server-side key for AI-assisted features; communication drafting has a non-AI fallback when unavailable |

Start the Next.js development server:

~~~bash
npm run dev
~~~

### 2. Run the optimizer service

In a second terminal:

~~~bash
cd optimizer-service
python -m venv .venv
~~~

Activate the environment and install dependencies:

~~~bash
# macOS / Linux
source .venv/bin/activate

# Windows PowerShell
.venv\Scripts\Activate.ps1

pip install -r requirements.txt
~~~

Set OPTIMIZER_API_KEY in the optimizer service environment to the same secret configured in the web app, then start the API:

~~~bash
uvicorn main:app --reload --port 8000
~~~

For local development, set OPTIMIZER_SERVICE_URL=http://127.0.0.1:8000 in .env.local. The service exposes a public /health check; optimization and export endpoints require the X-Optimizer-Key header.

## Tests and checks

From the repository root:

~~~bash
npm run typecheck
npm run test:scheduling
npm run build
~~~

For the Python optimizer, from optimizer-service/:

~~~bash
python test_solver.py
python test_exports.py
python test_api_auth.py
~~~

The GitHub Actions workflow runs the web checks, optimizer tests, dependency audit, and PostgreSQL integration/concurrency tests for timetable decisions.

## Database migration note

The timestamped files in `supabase/migrations/` now match all 15 migration versions recorded in the production Supabase project's migration history. The older `0001_init.sql`, `0002_rls.sql`, and `0003_storage.sql` files are legacy bootstrap SQL retained for local setup and test fixtures; they are not part of that timestamped production migration ledger. CI applies the relevant bootstrap and timestamped SQL to an isolated PostgreSQL instance. Do not run `supabase db push` against production until a clean local replay and the treatment of these legacy bootstrap files have been explicitly validated.

## Security notes

- Keep SUPABASE_SERVICE_ROLE_KEY and OPTIMIZER_API_KEY server-side. Do not prefix them with NEXT_PUBLIC_.
- Database access is protected with Supabase Row Level Security and server-side role/department checks.
- Timetable proposal decisions are performed by a PostgreSQL function that validates the caller and serializes competing decisions.

---

Built as a practical academic scheduling and workload-management project.
