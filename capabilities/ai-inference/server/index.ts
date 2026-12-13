import type { CapabilityModule, CapabilityServiceContext } from "../../../platform/runtime/contracts.js";

export type AIMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type GenerationRequest = {
  messages: AIMessage[];
  options?: {
    temperature?: number;
    maxOutputTokens?: number;
  };
};

export type GenerationResult = {
  text: string;
  finishReason?: "stop" | "length" | "other";
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
  };
};

export type AIErrorCategory =
  | "disabled"
  | "configuration"
  | "invalid_request"
  | "provider_error"
  | "provider_unavailable";

export class AIInferenceError extends Error {
  readonly category: AIErrorCategory;
  readonly retryable: boolean;

  constructor(category: AIErrorCategory, message: string, retryable = false) {
    super(message);
    this.name = "AIInferenceError";
    this.category = category;
    this.retryable = retryable;
  }
}

export type AIProvider = {
  generate(request: GenerationRequest): Promise<GenerationResult>;
  isAvailable?(): boolean;
};

export type AIInferenceService = {
  status(): { available: boolean };
  generate(request: GenerationRequest): Promise<GenerationResult>;
};

type WorkersAI = {
  run(
    model: string,
    input: {
      messages: AIMessage[];
      max_tokens: number;
      temperature: number;
    }
  ): Promise<unknown>;
};

type AIInferenceEnvironment = {
  AI_ENABLED?: string;
  AI_MODEL?: string;
  AI?: WorkersAI;
};

const DEFAULT_MODEL = "@cf/meta/llama-3.1-8b-instruct-fast";
const DEFAULT_MAX_OUTPUT_TOKENS = 768;
const MAX_OUTPUT_TOKENS = 1024;
const MAX_MESSAGES = 40;
const MAX_MESSAGE_CHARS = 12_000;

function assertRequest(request: GenerationRequest): void {
  if (!request || !Array.isArray(request.messages) || request.messages.length === 0) {
    throw new AIInferenceError("invalid_request", "At least one message is required.");
  }
  if (request.messages.length > MAX_MESSAGES) {
    throw new AIInferenceError("invalid_request", "The request contains too many messages.");
  }

  let totalChars = 0;
  for (const message of request.messages) {
    if (!message || !["system", "user", "assistant"].includes(message.role) ||
        typeof message.content !== "string" || message.content.trim().length === 0) {
      throw new AIInferenceError("invalid_request", "Each message must have a supported role and non-empty text.");
    }
    totalChars += message.content.length;
  }
  if (totalChars > MAX_MESSAGE_CHARS) {
    throw new AIInferenceError("invalid_request", "The request exceeds the message size limit.");
  }

  const options = request.options;
  if (options?.temperature !== undefined &&
      (!Number.isFinite(options.temperature) || options.temperature < 0 || options.temperature > 2)) {
    throw new AIInferenceError("invalid_request", "Temperature must be between 0 and 2.");
  }
  if (options?.maxOutputTokens !== undefined &&
      (!Number.isInteger(options.maxOutputTokens) || options.maxOutputTokens < 1 ||
       options.maxOutputTokens > MAX_OUTPUT_TOKENS)) {
    throw new AIInferenceError("invalid_request", "Maximum output tokens must be an integer between 1 and 1024.");
  }
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" ? value as Record<string, unknown> : {};
}

function optionalCount(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function normalizeFinishReason(value: unknown): GenerationResult["finishReason"] {
  if (value === "stop" || value === "length") return value;
  return typeof value === "string" && value.length > 0 ? "other" : undefined;
}

function normalizeWorkersAIResponse(value: unknown): GenerationResult {
  const response = record(value);
  if (typeof response.response !== "string") {
    throw new AIInferenceError("provider_error", "The AI provider returned an unusable response.", true);
  }

  const usage = record(response.usage);
  const inputTokens = optionalCount(usage.input_tokens ?? usage.prompt_tokens);
  const outputTokens = optionalCount(usage.output_tokens ?? usage.completion_tokens);
  const normalizedUsage = inputTokens === undefined && outputTokens === undefined
    ? undefined
    : {
        ...(inputTokens === undefined ? {} : { inputTokens }),
        ...(outputTokens === undefined ? {} : { outputTokens })
      };

  const finishReason = normalizeFinishReason(response.finish_reason ?? response.finishReason);
  return {
    text: response.response,
    ...(finishReason === undefined ? {} : { finishReason }),
    ...(normalizedUsage === undefined ? {} : { usage: normalizedUsage })
  };
}

export function createNativeWorkersAIProvider(
  env: AIInferenceEnvironment
): AIProvider {
  return {
    isAvailable: () => typeof env.AI?.run === "function",
    async generate(request) {
      if (typeof env.AI?.run !== "function") {
        throw new AIInferenceError("configuration", "The Native Workers AI binding is not configured.");
      }
      const model = env.AI_MODEL?.trim() || DEFAULT_MODEL;
      try {
        const response = await env.AI.run(model, {
          messages: request.messages,
          max_tokens: request.options?.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
          temperature: request.options?.temperature ?? 0.2
        });
        return normalizeWorkersAIResponse(response);
      } catch (error) {
        if (error instanceof AIInferenceError) throw error;
        throw new AIInferenceError("provider_unavailable", "The AI provider is temporarily unavailable.", true);
      }
    }
  };
}

export function createAIInferenceService(
  context: CapabilityServiceContext<AIInferenceEnvironment>,
  provider: AIProvider = createNativeWorkersAIProvider(context.env)
) {
  const enabled = context.env.AI_ENABLED === "true";
  const available = () => enabled && (provider.isAvailable?.() ?? true);
  return {
    status: () => ({ available: available() }),
    async generate(request: GenerationRequest): Promise<GenerationResult> {
      if (!enabled) throw new AIInferenceError("disabled", "AI inference is disabled.");
      if (!available()) throw new AIInferenceError("configuration", "The AI provider is not configured.");
      assertRequest(request);
      return provider.generate(request);
    }
  } satisfies AIInferenceService;
}

export const capability: CapabilityModule<AIInferenceEnvironment> = {
  kind: "capability",
  id: "ai-inference",
  createServices: (context) => createAIInferenceService(context)
};
