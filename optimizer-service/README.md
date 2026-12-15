# LoadBalance optimizer service

The Python service powers timetable optimization and document exports for the Next.js application. It uses Google OR-Tools CP-SAT for constraint-based scheduling and FastAPI for its HTTP API.

## Responsibilities

- solver.py contains the CP-SAT timetable model, including faculty qualification, availability, section/faculty conflict, session-count, and weekly workload constraints.
- main.py exposes the optimization and export endpoints.
- exports/ contains PDF and PowerPoint generation.
- test_solver.py, test_exports.py, and test_api_auth.py cover solver behavior, generated documents, and API-key protection.

## Run locally

Requires Python 3.11.

~~~bash
python -m venv .venv

# macOS / Linux
source .venv/bin/activate

# Windows PowerShell
.venv\Scripts\Activate.ps1

pip install -r requirements.txt
~~~

Set a strong OPTIMIZER_API_KEY in the service environment, then run:

~~~bash
uvicorn main:app --reload --port 8000
~~~

The Next.js application should use the same secret and set OPTIMIZER_SERVICE_URL=http://127.0.0.1:8000.

## API

- GET / and GET /health — public health checks.
- POST /optimize — generate a timetable proposal.
- POST /exports/pdf/lesson-plan
- POST /exports/pdf/quiz
- POST /exports/pdf/assignment
- POST /exports/pdf/circulation-timetable
- POST /exports/pptx

All optimization and export endpoints require the X-Optimizer-Key header. The key is checked using a constant-time comparison; requests are rejected if the service key is missing or incorrect.

## Run tests

~~~bash
python test_solver.py
python test_exports.py
python test_api_auth.py
~~~

## Deploy

For a Render Web Service:

- **Root directory:** optimizer-service
- **Build command:** pip install -r requirements.txt
- **Start command:** uvicorn main:app --host 0.0.0.0 --port $PORT
- **Environment variable:** set OPTIMIZER_API_KEY to a strong secret.

Then configure the web app's OPTIMIZER_SERVICE_URL to the service URL and its OPTIMIZER_API_KEY to the same secret. Do not expose the key in client-side code.
