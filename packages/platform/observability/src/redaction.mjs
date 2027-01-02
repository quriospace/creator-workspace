const SENSITIVE_KEY = /(secret|token|password|credential|authorization|cookie|private.?key|service.?role.?key|database.?url|api.?key)/i;
const SENSITIVE_ENVIRONMENT_KEY = /(secret|token|password|credential|private.?key|service.?role.?key|database.?url|api.?key)/i;

export function createPlatformRedactor(environment = {}) {
  const secrets = Object.entries(environment)
    .filter(([key, value]) => SENSITIVE_ENVIRONMENT_KEY.test(key) && typeof value === "string" && value.length > 0)
    .map(([, value]) => value)
    .sort((a, b) => b.length - a.length);

  function text(value) {
    let result = String(value)
      .replace(/(postgres(?:ql)?:\/\/)[^@\s]+@/gi, "$1[redacted]@")
      .replace(/(https?:\/\/)[^/@\s]+:[^/@\s]+@/gi, "$1[redacted]@")
      .replace(/\bBearer\s+[A-Za-z0-9._~+\/-]+=*/gi, "Bearer [redacted]")
      .replace(/((?:token|secret|password|authorization|api[_-]?key)\s*[:=]\s*)["']?[^\s"'&,;]+/gi, "$1[redacted]");
    for (const secret of secrets) result = result.split(secret).join("[redacted]");
    return result;
  }

  function sanitize(value, key = "") {
    if (SENSITIVE_KEY.test(key)) return "[redacted]";
    if (typeof value === "string") return text(value);
    if (Array.isArray(value)) return value.map(item => sanitize(item));
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([name, child]) => [name, sanitize(child, name)]));
    }
    return value;
  }

  return Object.freeze({ text, value: value => sanitize(value) });
}
