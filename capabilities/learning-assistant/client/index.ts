export type LearningTask = "explain" | "summarize" | "practice" | "tutor";
export type LearningLevel = "primary" | "middle" | "secondary" | "general";

export interface LearningRequest {
  task: LearningTask;
  input: string;
  level?: LearningLevel;
  /** Optional prior conversation or reference material, treated as untrusted context. */
  context?: string;
}

export interface LearningAssistantStatus {
  available: boolean;
  tasks: LearningTask[];
}

interface Payload {
  response?: unknown;
  error?: unknown;
  available?: unknown;
  tasks?: unknown;
}

export class LearningAssistantError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "LearningAssistantError";
    this.status = status;
  }
}

async function readPayload(response: Response): Promise<Payload> {
  return await response.json().catch(() => ({})) as Payload;
}

export async function generate(
  request: LearningRequest,
  options: { signal?: AbortSignal } = {}
): Promise<string> {
  const response = await fetch("/api/capabilities/learning-assistant/generate", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
    signal: options.signal
  });
  const payload = await readPayload(response);
  if (!response.ok) {
    throw new LearningAssistantError(
      typeof payload.error === "string" ? payload.error : "The learning request could not be completed.",
      response.status
    );
  }
  if (typeof payload.response !== "string" || !payload.response.trim()) {
    throw new LearningAssistantError("The learning service returned an invalid response.", response.status);
  }
  return payload.response.trim();
}

export async function status(options: { signal?: AbortSignal } = {}): Promise<LearningAssistantStatus> {
  const response = await fetch("/api/capabilities/learning-assistant/status", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    signal: options.signal
  });
  const payload = await readPayload(response);
  if (!response.ok || typeof payload.available !== "boolean" || !Array.isArray(payload.tasks)) {
    throw new LearningAssistantError("Learning Assistant availability could not be checked.", response.status);
  }
  return { available: payload.available, tasks: payload.tasks as LearningTask[] };
}

export const learningAssistant = { generate, status };
