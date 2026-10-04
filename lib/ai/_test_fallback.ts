import { generateFormalRequestTextAI } from "./communicationGenerator";

async function main() {
  // No GROQ_API_KEY is set in this environment — this exercises the exact
  // real-world state right now (no live key configured yet) and proves the
  // fallback produces a complete, usable result rather than crashing or
  // returning something empty.
  const result = await generateFormalRequestTextAI({
    requesterName: "Dr. Priya N",
    hodName: "Dr. Arjun Kumar",
    departmentName: "CSE-AI",
    type: "leave",
    startDate: "2026-09-10",
    endDate: "2026-09-12",
    mandatory: true,
    reason: "Medical procedure",
  });

  if (result.source !== "fallback") {
    throw new Error(`FAILED: expected fallback source with no API key, got '${result.source}'`);
  }
  if (!result.subject || !result.body) {
    throw new Error("FAILED: fallback result is missing subject or body");
  }
  if (!result.body.includes("Dr. Priya N") || !result.body.includes("Dr. Arjun Kumar")) {
    throw new Error("FAILED: fallback body doesn't contain the actual names passed in");
  }

  console.log("  PASS: with no GROQ_API_KEY set, generateFormalRequestTextAI falls back cleanly");
  console.log("  PASS: fallback result has a complete, correctly-personalized subject and body");
  console.log("\nFallback path verified.");
}

main();
