# LoadBalance optimizer service

The one Python piece of the stack — everything else is Next.js/TypeScript.
Exists solely because Google OR-Tools CP-SAT (the real constraint solver
used to build/rebalance timetables) has no good equivalent in the JS
ecosystem.

## What's here

- `solver.py` — the actual CP-SAT model. Hard constraints: no double-booked
  section/faculty per time slot, only qualified faculty assigned, exact
  required sessions per course, weekly hour caps (hard normally, soft with
  an explicit reported exception during mandatory-leave scenarios — this
  matches the spec's "never silently violate the cap" rule).
- `main.py` — FastAPI wrapper exposing `POST /optimize` and `GET /health`.
  This is the only file the Next.js app talks to.
- `test_solver.py` — a runnable verification script, not just an import
  check. Re-derives every hard constraint independently from raw output
  (doesn't trust the solver's own bookkeeping) and includes a scenario
  specifically engineered so an exception *must* fire, proving that code
  path works and not just the happy path.

## Running it locally

```bash
python3 -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt

python3 test_solver.py          # should print "All optimizer tests passed."

uvicorn main:app --reload --port 8123
# then POST to http://127.0.0.1:8123/optimize — see test_solver.py for a
# realistic request shape, or the OptimizeRequestIn schema in main.py
```

## Deploying (Render)

1. New Web Service → point at this `optimizer-service/` folder.
2. Build command: `pip install -r requirements.txt`
3. Start command: `uvicorn main:app --host 0.0.0.0 --port $PORT`
4. No environment variables needed yet — this service doesn't talk to
   Supabase or Groq directly; the Next.js app calls it and handles all of
   that itself.
5. Once deployed, put the Render URL into the Next.js app's env as
   `OPTIMIZER_SERVICE_URL` (that wiring happens on the Next.js side, not
   here).

## What's NOT here yet

Document generation (ReportLab for PDFs, python-pptx for slide decks) is
listed in `requirements.txt` already since it'll live in this same service
per the stack decision (one small Python service doing both "smart" jobs),
but the actual export endpoints aren't built yet — that's a later step.
