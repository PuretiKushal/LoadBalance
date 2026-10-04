# AI layer

Three features from the spec, all routed through one Groq client
(`groq.ts`) — matches "single AI provider, server-side only, never a
client-side call."

- `communicationGenerator.ts` — drafts formal request wording; falls back
  to the deterministic template (`lib/requests/templates.ts`) if Groq is
  unavailable, so a leave request submission is never blocked by an AI
  outage.
- `hodDecisionAssistant.ts` — analyzes leave-request impact using real
  department data (affected sessions, possible substitutes and their
  current load). Advisory only — never writes to `plan_versions` or
  `timetable_entries`; the OR-Tools optimizer remains the sole source of
  truth for feasibility.
- `facultyCopilot.ts` — lesson plans, quizzes, assignments, PPT outlines.
  PPT output is validated structured JSON, ready to be handed to
  `python-pptx` in the optimizer-service once the export endpoints are
  built.

## What's genuinely verified vs. what needs a real key

This sandbox can't reach `api.groq.com` (outside the allowed network list)
and there's no live API key yet, so:

**Verified for real, right now:**
- `lib/ai/_test_schemas.ts` — runs every Zod schema against valid AND
  deliberately malformed/hallucinated JSON shapes (missing fields, wrong
  types, conversational text wrapped around JSON, an out-of-range quiz
  answer index) and confirms each is accepted or rejected correctly.
- `lib/ai/_test_fallback.ts` — runs `generateFormalRequestTextAI` with no
  `GROQ_API_KEY` set (the actual current state) and confirms it falls back
  cleanly to a complete, correctly-personalized result rather than
  crashing or returning something empty.

Run either with `npx tsx lib/ai/_test_schemas.ts` (needs `tsx` —
`npm install --no-save tsx` if it's not already there).

**NOT yet verified — needs a real `GROQ_API_KEY`:**
- That Groq actually returns well-formed JSON for these prompts in
  practice (the schemas will catch it if not, but nobody's watched it
  succeed against the live API yet).
- The actual quality/usefulness of the generated content.

## Setup

Add to the Next.js app's environment:
```
GROQ_API_KEY=your-key-here
```
No other configuration needed — there's no separate AI service to deploy;
this all runs as Next.js Server Actions.
