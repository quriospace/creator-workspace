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
function record(value) { return value !== null && typeof value === "object" && !Array.isArray(value) ? value : {}; }
function count(value) { return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined; }
function textFromParts(value) {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return undefined;
  const parts = value.map(part => typeof part === "string" ? part :
    typeof part?.text === "string" && (part.type === undefined || part.type === "text") ? part.text : "").filter(Boolean);
  return parts.length ? parts.join("") : undefined;
}
function extractText(value) {
  if (typeof value === "string") return { text: value, metadata: {} };
  const root = record(value);
  const choice = Array.isArray(root.choices) ? record(root.choices[0]) : {};
  const message = record(choice.message);
  const candidates = [
    root.response,
    root.output_text,
    root.text,
    root.content,
    message.content,
    choice.text
  ];
  for (const candidate of candidates) {
    const text = textFromParts(candidate);
    if (typeof text === "string") return { text, metadata: choice };
  }
  return { text: undefined, metadata: choice };
}
function unusableResponse(value, text) {
  console.warn("Cloudflare Workers AI returned an unusable response", {
    responseType: value === null ? "null" : Array.isArray(value) ? "array" : typeof value,
    responseKeys: value !== null && typeof value === "object" ? Object.keys(value).slice(0, 12) : [],
    textType: typeof text,
    textLength: typeof text === "string" ? text.length : undefined,
    textEmpty: typeof text === "string" ? !text.trim() : undefined
  });
  throw new CloudflareAIProviderError("provider_error", "The AI provider returned an unusable response.");
}
function normalizeResponse(value) {
  const { text, metadata } = extractText(value);
  if (typeof text !== "string" || !text.trim()) return unusableResponse(value, text);
  const response = record(value);
  const usage = record(response.usage);
  const inputTokens = count(usage.input_tokens ?? usage.prompt_tokens);
  const outputTokens = count(usage.output_tokens ?? usage.completion_tokens);
  const finishReason = response.finish_reason ?? response.finishReason ?? metadata.finish_reason ?? metadata.finishReason;
  return Object.freeze({
    text: text.trim(),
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

export function createRuntimeServices({ config = {}, env = {} } = {}) {
  const name = value => typeof value === "string" && /^[A-Z][A-Z0-9_]*$/.test(value);
  if (!name(config.bindingEnv) || !name(config.enabledEnv) || (config.modelEnv !== undefined && !name(config.modelEnv))) throw new TypeError("Cloudflare AI runtime configuration requires valid bindingEnv and enabledEnv names.");
  const provider = createCloudflareAIProvider({ binding: env[config.bindingEnv], model: config.modelEnv ? env[config.modelEnv] : DEFAULT_MODEL, enabled: env[config.enabledEnv] === "true" });
  return Object.freeze({ "ai.provider.generate": request => provider.generate(request), "ai.provider.status": () => provider.status() });
}
