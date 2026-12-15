# LoadBalance AI layer

The AI features run inside Next.js server-side actions and share one Groq client in groq.ts. The API key is never sent to the browser.

## Features

- communicationGenerator.ts drafts formal wording for faculty requests. It falls back to deterministic templates if Groq is unavailable, so request submission does not depend on an AI response.
- hodDecisionAssistant.ts provides advisory analysis of leave-request impact using department data. It does not approve requests or write timetable records; the OR-Tools optimizer remains responsible for scheduling feasibility.
- facultyCopilot.ts generates structured lesson plans, quizzes, assignments, and presentation outlines. The optimizer service provides PDF and PowerPoint export endpoints for supported document types.

## Configuration

Set GROQ_API_KEY in the Next.js server environment to enable Groq-backed features. It is optional for the core application. Without it, communication drafting uses its deterministic fallback; AI-specific actions that require Groq cannot generate a live response.

Never expose GROQ_API_KEY through a NEXT_PUBLIC_ variable or client-side code.

## Validation

The repository includes schema and fallback test scripts in this directory. The actual quality and availability of live Groq responses depend on the configured API key and provider availability.
