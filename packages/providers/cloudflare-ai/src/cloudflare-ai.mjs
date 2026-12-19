const DEFAULT_MODEL = "@cf/meta/llama-3.1-8b-instruct-fast";
const DEFAULT_MAX_OUTPUT_TOKENS = 512;
const MAX_OUTPUT_TOKENS = 768;

export class CloudflareAIProviderError extends Error {
  constructor(category, message, retryable = false) {
    super(message);
    this.name = "CloudflareAIProviderError";
    this.category = category;
    this.retryable = retryable;
  }
}
function record(value) { return value !== null && typeof value === "object" ? value : {}; }
function count(value) { return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined; }
function unusableResponse(value, response) {
  const text = response.response;
  const finishReason = response.finish_reason ?? response.finishReason;
  console.warn("Cloudflare Workers AI returned an unusable response", {
    responseType: value === null ? "null" : Array.isArray(value) ? "array" : typeof value,
    responseKeys: value !== null && typeof value === "object" ? Object.keys(value).slice(0, 12) : [],
    textType: typeof text,
    textLength: typeof text === "string" ? text.length : undefined,
    textEmpty: typeof text === "string" ? !text.trim() : undefined,
    finishReason: finishReason === "stop" || finishReason === "length" ? finishReason :
      typeof finishReason === "string" ? "other" : undefined
  });
  throw new CloudflareAIProviderError("provider_error", "The AI provider returned an unusable response.");
}
function normalizeResponse(value) {
  const response = typeof value === "string" ? { response: value } : record(value);
  if (typeof response.response !== "string" || !response.response.trim()) {
    return unusableResponse(value, response);
  }
  if (response.response.length > 8000) {
    return unusableResponse(value, response);
  }
  const usage = record(response.usage);
  const inputTokens = count(usage.input_tokens ?? usage.prompt_tokens);
  const outputTokens = count(usage.output_tokens ?? usage.completion_tokens);
  const finishReason = response.finish_reason ?? response.finishReason;
  return Object.freeze({
    text: response.response.trim(),
    ...(finishReason === "stop" || finishReason === "length" ? { finishReason } :
      typeof finishReason === "string" && finishReason ? { finishReason: "other" } : {}),
    ...(inputTokens === undefined && outputTokens === undefined ? {} : {
      usage: Object.freeze({
        ...(inputTokens === undefined ? {} : { inputTokens }),
        ...(outputTokens === undefined ? {} : { outputTokens })
      })
    })
  });
}
export function createCloudflareAIProvider({ binding, model = DEFAULT_MODEL, enabled = false } = {}) {
  if (typeof model !== "string" || !model.trim() || model.length > 200) {
    throw new TypeError("A valid trusted Cloudflare AI model identifier is required.");
  }
  const isEnabled = enabled === true;
  const isAvailable = () => isEnabled && typeof binding?.run === "function";
  return Object.freeze({
    status() { return Object.freeze({ available: isAvailable() }); },
    async generate(request) {
      if (!isEnabled) throw new CloudflareAIProviderError("disabled", "AI inference is disabled.");
      if (typeof binding?.run !== "function") {
        throw new CloudflareAIProviderError("configuration", "The Cloudflare Workers AI binding is not configured.");
      }
      const maxTokens = request.options?.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS;
      if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > MAX_OUTPUT_TOKENS) {
        throw new CloudflareAIProviderError("invalid_request", "The requested output limit is invalid.");
      }
      try {
        const result = await binding.run(model.trim(), {
          messages: request.messages,
          max_tokens: maxTokens,
          temperature: request.options?.temperature ?? 0.2
        });
        return normalizeResponse(result);
      } catch (error) {
        if (error instanceof CloudflareAIProviderError) throw error;
        console.warn("Cloudflare Workers AI inference failed", {
          errorName: typeof error?.name === "string" ? error.name : "unknown",
          status: Number.isInteger(error?.status) ? error.status : Number.isInteger(error?.statusCode) ? error.statusCode : undefined,
          code: typeof error?.code === "string" ? error.code.slice(0, 80) : undefined
        });
        throw new CloudflareAIProviderError("provider_unavailable", "Cloudflare Workers AI is temporarily unavailable.", true);
      }
    }
  });
}
