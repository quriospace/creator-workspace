export type AITask = "explain" | "summarize" | "practice" | "tutor";
export type AILearningLevel = "primary" | "middle" | "secondary" | "general";
export interface AIRequest { task: AITask; input: string; level?: AILearningLevel; /** Optional prior conversation or reference material, treated as untrusted context. */ context?: string; }
export interface AIStatus { available: boolean; tasks: AITask[]; }
interface Payload { response?: unknown; error?: unknown; available?: unknown; tasks?: unknown; }

export class AIError extends Error {
  readonly status: number;
  constructor(message: string, status: number) { super(message); this.name = "AIError"; this.status = status; }
}
async function readPayload(response: Response): Promise<Payload> {
  return await response.json().catch(() => ({})) as Payload;
}
export async function generate(request: AIRequest, options: { signal?: AbortSignal } = {}): Promise<string> {
  const response = await fetch("/api/capabilities/ai/generate", {
    method: "POST", credentials: "same-origin", cache: "no-store",
    headers: { "content-type": "application/json" }, body: JSON.stringify(request), signal: options.signal
  });
  const payload = await readPayload(response);
  if (!response.ok) throw new AIError(typeof payload.error === "string" ? payload.error : "The AI request could not be completed.", response.status);
  if (typeof payload.response !== "string" || !payload.response.trim()) throw new AIError("The AI service returned an invalid response.", response.status);
  return payload.response.trim();
}
export async function status(options: { signal?: AbortSignal } = {}): Promise<AIStatus> {
  const response = await fetch("/api/capabilities/ai/status", {
    method: "GET", credentials: "same-origin", cache: "no-store", signal: options.signal
  });
  const payload = await readPayload(response);
  if (!response.ok || typeof payload.available !== "boolean" || !Array.isArray(payload.tasks)) {
    throw new AIError("AI availability could not be checked.", response.status);
  }
  return { available: payload.available, tasks: payload.tasks as AITask[] };
}
export const ai = { generate, status };
