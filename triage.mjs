export const ALLOWED_TOPICS = new Set(["delivery", "pricing", "other"]);
export const MODEL_TIMEOUT_MS = 300;
export const MAX_BODY_BYTES = 64 * 1024;

export const MANUAL_REVIEW = Object.freeze({ status: "manual_review", topic: null, draft: null });
export const INVALID_INPUT = Object.freeze({ status: "invalid_input" });

// Parses the raw request body. Returns the text, or null when input is missing, blank, non-string or not JSON.
export function parseInput(rawBody) {
  let body;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return null;
  }
  if (body === null || typeof body !== "object" || Array.isArray(body)) return null;
  const { text } = body;
  if (typeof text !== "string" || text.trim() === "") return null;
  return text;
}

// The model output is untrusted: it must be JSON with an allowed topic and a non-blank draft.
export function validateModelOutput(raw) {
  if (typeof raw !== "string") return null;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== "object") return null;
  const { topic, draft } = parsed;
  if (typeof topic !== "string" || !ALLOWED_TOPICS.has(topic)) return null;
  if (typeof draft !== "string" || draft.trim() === "") return null;
  return { topic, draft: draft.trim() };
}

// Calls the model with a hard deadline. Any timeout, thrown error or invalid output -> manual review.
export async function triage(text, classify, { timeoutMs = MODEL_TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error("model timeout"));
    }, timeoutMs);
  });
  try {
    const raw = await Promise.race([classify(text, { signal: controller.signal }), deadline]);
    const result = validateModelOutput(raw);
    return result ? { status: "ready", ...result } : MANUAL_REVIEW;
  } catch {
    return MANUAL_REVIEW;
  } finally {
    clearTimeout(timer);
  }
}
