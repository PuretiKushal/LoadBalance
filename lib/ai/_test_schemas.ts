import { pptOutlineSchema, quizSchema, hodAnalysisSchema, parseAiJson } from "./schemas";

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(`FAILED: ${message}`);
  console.log(`  PASS: ${message}`);
}

// --- valid PPT outline should pass ---
const validPpt = JSON.stringify({
  title: "Database Normalization",
  slides: [
    { title: "What is Normalization?", bullets: ["Reduces redundancy", "Improves integrity"] },
    { title: "1NF", bullets: ["Atomic values", "No repeating groups"] },
  ],
});
{
  const result = parseAiJson(pptOutlineSchema, validPpt);
  assert(result.ok === true, "valid PPT outline parses successfully");
  if (result.ok) assert(result.data.slides.length === 2, "valid PPT outline has correct slide count");
}

// --- PPT outline missing required fields should be REJECTED, not silently coerced ---
const malformedPpt = JSON.stringify({ title: "Missing slides entirely" });
{
  const result = parseAiJson(pptOutlineSchema, malformedPpt);
  assert(result.ok === false, "PPT outline missing 'slides' is correctly rejected");
}

// --- PPT outline with wrong types (AI hallucinating a string instead of an array) ---
const wrongTypesPpt = JSON.stringify({ title: "Bad", slides: "not an array" });
{
  const result = parseAiJson(pptOutlineSchema, wrongTypesPpt);
  assert(result.ok === false, "PPT outline with slides as a string (not array) is correctly rejected");
}

// --- non-JSON garbage (AI adding conversational preamble instead of pure JSON) ---
const notJson = "Sure! Here's your PPT outline:\n\n{ \"title\": \"oops\" }";
{
  const result = parseAiJson(pptOutlineSchema, notJson);
  assert(result.ok === false, "AI response with conversational preamble around JSON is correctly rejected");
}

// --- quiz with an out-of-range correctAnswerIndex must now be REJECTED
// (this used to silently pass — a real gap I found and fixed, not a
// pre-existing test) ---
const quizWithBadIndex = JSON.stringify({
  title: "SQL Basics",
  questions: [
    { question: "What does SQL stand for?", difficulty: "easy", options: ["A", "B"], correctAnswerIndex: 5 },
  ],
});
{
  const result = parseAiJson(quizSchema, quizWithBadIndex);
  assert(result.ok === false, "quiz with an out-of-range correctAnswerIndex is now correctly rejected");
}

// --- a valid, in-range quiz should still pass ---
const validQuiz = JSON.stringify({
  title: "SQL Basics",
  questions: [
    { question: "What does SQL stand for?", difficulty: "easy", options: ["A", "B", "C"], correctAnswerIndex: 1 },
  ],
});
{
  const result = parseAiJson(quizSchema, validQuiz);
  assert(result.ok === true, "a valid quiz with correctAnswerIndex in range still parses successfully");
}

// --- HOD analysis with an invalid enum value should be rejected ---
const badFeasibility = JSON.stringify({
  summary: "test",
  affectedSessions: [],
  feasibility: "totally fine probably", // not one of the 3 allowed enum values
  reasoning: "test",
});
{
  const result = parseAiJson(hodAnalysisSchema, badFeasibility);
  assert(result.ok === false, "HOD analysis with an invalid feasibility enum value is correctly rejected");
}

console.log("\nAll AI schema validation tests passed.");
