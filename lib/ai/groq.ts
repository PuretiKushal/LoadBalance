/**
 * The ONE place this codebase talks to Groq. Every AI feature (Faculty
 * Copilot, HOD Decision Assistant, Communication Generator) routes through
 * this function — matches the spec's "single AI provider, one client"
 * rule, just relocated from a separate FastAPI service into a Next.js
 * server-only module (per the stack simplification: no client-side calls,
 * no key ever reaching the browser, same security boundary either way).
 */

const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_MODEL = "llama-3.3-70b-versatile";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatCompletionOptions {
  model?: string;
  temperature?: number;
  jsonMode?: boolean;
  maxTokens?: number;
}

export class GroqUnavailableError extends Error {}

export async function chatCompletion(messages: ChatMessage[], options: ChatCompletionOptions = {}): Promise<string> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw new GroqUnavailableError(
      "GROQ_API_KEY is not set. AI features degrade to their non-AI fallback until this is configured."
    );
  }

  let response: Response;
  try {
    response = await fetch(GROQ_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: options.model ?? DEFAULT_MODEL,
        messages,
        temperature: options.temperature ?? 0.4,
        max_tokens: options.maxTokens ?? 1024,
        ...(options.jsonMode ? { response_format: { type: "json_object" } } : {}),
      }),
      cache: "no-store",
    });
  } catch (networkError) {
    throw new GroqUnavailableError(`Could not reach Groq: ${(networkError as Error).message}`);
  }

  if (!response.ok) {
    throw new GroqUnavailableError(`Groq returned ${response.status}: ${await response.text()}`);
  }

  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string") {
    throw new GroqUnavailableError("Groq response did not contain the expected content field");
  }
  return content;
}
