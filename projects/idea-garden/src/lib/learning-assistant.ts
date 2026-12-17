import { getSupabase } from "./supabase";

export type LearningTask = "explain" | "summarize" | "practice" | "tutor";
export interface LearningAssistantStatus {
  available: boolean;
  tasks: LearningTask[];
}
export class LearningAssistantError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "LearningAssistantError";
    this.status = status;
  }
}

async function requestHeaders(): Promise<Record<string, string>> {
  const { data, error } = await getSupabase().auth.getSession();
  if (error) throw error;
  const token = data.session?.access_token;
  if (!token) throw new LearningAssistantError("Sign in before using the Learning Assistant.", 401);
  return {
    "content-type": "application/json",
    authorization: "Bearer " + token
  };
}

async function readPayload(response: Response): Promise<Record<string, unknown>> {
  return await response.json().catch(() => ({})) as Record<string, unknown>;
}

export async function generate(
  request: { task: LearningTask; input: string; level?: string; context?: string },
  options: { signal?: AbortSignal } = {}
): Promise<string> {
  const response = await fetch("/api/learning-assistant/generate", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: await requestHeaders(),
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
  const response = await fetch("/api/learning-assistant/status", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    headers: await requestHeaders(),
    signal: options.signal
  });
  const payload = await readPayload(response);
  if (!response.ok || typeof payload.available !== "boolean" || !Array.isArray(payload.tasks)) {
    throw new LearningAssistantError("Learning Assistant availability could not be checked.", response.status);
  }
  return { available: payload.available, tasks: payload.tasks as LearningTask[] };
}

export const learningAssistant = { generate, status };
