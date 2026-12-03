export type KitAITask = "explain" | "summarize" | "practice" | "tutor";
export type KitAILearningLevel = "primary" | "middle" | "secondary" | "general";

export interface KitAIRequest {
  task: KitAITask;
  input: string;
  level?: KitAILearningLevel;
  context?: string;
}

export interface KitAIStatus {
  available: boolean;
  tasks: KitAITask[];
}

interface KitAIResponse {
  response?: unknown;
  error?: unknown;
}

export class KitAIError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "KitAIError";
    this.status = status;
  }
}

/** Sends one educational request to the workspace's same-origin Kit AI endpoint. */
export async function generateKitAI(
  request: KitAIRequest,
  options: { signal?: AbortSignal } = {}
): Promise<string> {
  const response = await fetch("/api/ai", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
    signal: options.signal
  });

  const payload = await response.json().catch(() => ({})) as KitAIResponse;
  if (!response.ok) {
    const message = typeof payload.error === "string"
      ? payload.error
      : "The AI request could not be completed.";
    throw new KitAIError(message, response.status);
  }
  if (typeof payload.response !== "string" || !payload.response.trim()) {
    throw new KitAIError("The AI service returned an invalid response.", response.status);
  }
  return payload.response.trim();
}

/** Checks availability without making an inference request. */
export async function getKitAIStatus(
  options: { signal?: AbortSignal } = {}
): Promise<KitAIStatus> {
  const response = await fetch("/api/ai/status", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    signal: options.signal
  });

  const payload = await response.json().catch(() => ({})) as Partial<KitAIStatus>;
  if (!response.ok || typeof payload.available !== "boolean" || !Array.isArray(payload.tasks)) {
    throw new KitAIError("Kit AI status could not be checked.", response.status);
  }
  return { available: payload.available, tasks: payload.tasks as KitAITask[] };
}

export const kitAI = {
  generate: generateKitAI,
  status: getKitAIStatus
};
