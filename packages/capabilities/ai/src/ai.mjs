const MAX_MESSAGES = 20;
const MAX_MESSAGE_CHARS = 12000;
const MAX_OUTPUT_TOKENS = 768;
const MAX_OUTPUT_CHARS_PER_TOKEN = 32;
const DEFAULT_MAX_OUTPUT_TOKENS = 512;
const ROLES = new Set(["system", "user", "assistant"]);

export class AICapabilityError extends Error {
  constructor(category, message, retryable = false) {
    super(message);
    this.name = "AICapabilityError";
    this.category = category;
    this.retryable = retryable;
  }
}
function validateRequest(request) {
  if (!request || typeof request !== "object" || Array.isArray(request) ||
      !Array.isArray(request.messages) || request.messages.length < 1) {
    throw new AICapabilityError("invalid_request", "At least one AI message is required.");
  }
  if (request.messages.length > MAX_MESSAGES) {
    throw new AICapabilityError("invalid_request", "The AI request contains too many messages.");
  }
  let total = 0;
  for (const message of request.messages) {
    if (!message || !ROLES.has(message.role) || typeof message.content !== "string" || !message.content.trim()) {
      throw new AICapabilityError("invalid_request", "Each AI message must have a supported role and non-empty text.");
    }
    total += message.content.length;
  }
  if (total > MAX_MESSAGE_CHARS) {
    throw new AICapabilityError("invalid_request", "The AI request exceeds the message size limit.");
  }
  const options = request.options ?? {};
  if (!options || typeof options !== "object" || Array.isArray(options) ||
      (options.temperature !== undefined && (!Number.isFinite(options.temperature) || options.temperature < 0 || options.temperature > 2)) ||
      (options.maxOutputTokens !== undefined && (!Number.isInteger(options.maxOutputTokens) || options.maxOutputTokens < 1 || options.maxOutputTokens > MAX_OUTPUT_TOKENS))) {
    throw new AICapabilityError("invalid_request", "The AI generation options are invalid.");
  }
}
export async function createCapability({ services = {} } = {}) {
  const generateProvider = services["ai.provider.generate"];
  const providerStatus = services["ai.provider.status"];
  if (typeof generateProvider !== "function" || typeof providerStatus !== "function") {
    throw new Error("AI capability requires ai.provider.generate and ai.provider.status.");
  }
  async function status() {
    const value = await providerStatus();
    return Object.freeze({ available: value?.available === true });
  }
  async function generate(request) {
    const current = await status();
    if (!current.available) throw new AICapabilityError("disabled", "AI is not available in this environment.");
    validateRequest(request);
    let result;
    try {
      result = await generateProvider(request);
    } catch (error) {
      const category = ["disabled", "configuration", "invalid_request", "provider_error", "provider_unavailable"].includes(error?.category)
        ? error.category : "provider_unavailable";
      throw new AICapabilityError(
        category,
        category === "invalid_request" ? "The AI request is invalid." :
          category === "provider_error" ? "The AI provider returned an unusable response." : "AI is temporarily unavailable.",
        category === "provider_unavailable"
      );
    }
    const maxOutputTokens = request.options?.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS;
    const maxOutputChars = maxOutputTokens * MAX_OUTPUT_CHARS_PER_TOKEN;
    if (!result || typeof result.text !== "string" || !result.text.trim() || result.text.length > maxOutputChars) {
      throw new AICapabilityError("provider_error", "The AI provider returned an unusable response.");
    }
    return Object.freeze({
      text: result.text.trim(),
      ...(result.finishReason ? { finishReason: result.finishReason } : {}),
      ...(result.usage ? { usage: Object.freeze({ ...result.usage }) } : {})
    });
  }
  return Object.freeze({
    id: "ai",
    version: "1.0.0",
    services: Object.freeze({ "ai.status": status, "ai.generate": generate })
  });
}
