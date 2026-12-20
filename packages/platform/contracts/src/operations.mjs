import path from "node:path";
import { randomUUID } from "node:crypto";
import { appendFile, mkdir, lstat } from "node:fs/promises";
import { resolveWithin } from "./application.mjs";

export const PLATFORM_CONTRACT_VERSION = 2;
export const OPERATION_KINDS = Object.freeze(["build", "test", "test:live", "deploy", "deployment:status", "deployment:rollback", "migrate:plan", "migrate:apply"]);
export const OPERATION_PROFILES = Object.freeze(["preview", "production"]);

function object(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError(label + " must be an object.");
  return value;
}
function optionalString(value, label) {
  if (value !== undefined && value !== null && typeof value !== "string") throw new TypeError(label + " must be a string or null.");
}
export class PlatformError extends Error {
  constructor(message, { code = "PLATFORM_OPERATION_FAILED", category = "operation", retryable = false, cause } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "PlatformError";
    this.code = code;
    this.category = category;
    this.retryable = Boolean(retryable);
  }
}
export function validateOperationContext(value) {
  const context = object(value, "Operation context");
  if (!OPERATION_KINDS.includes(context.operation)) throw new TypeError("Operation context has an unsupported operation.");
  object(context.application, "Operation context application");
  if (typeof context.application.id !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(context.application.id)) throw new TypeError("Operation context application ID is invalid.");
  if (context.profile !== null && context.profile !== undefined && !OPERATION_PROFILES.includes(context.profile)) throw new TypeError("Operation context profile is invalid.");
  optionalString(context.sourceCommit, "Operation context sourceCommit");
  if (context.applicationRoot !== undefined && context.applicationRoot !== null && (typeof context.applicationRoot !== "string" || !context.applicationRoot)) throw new TypeError("Operation context applicationRoot is invalid.");
  if (context.provider !== undefined && context.provider !== null && (typeof context.provider !== "string" || !context.provider)) throw new TypeError("Operation context provider is invalid.");
  if (context.providerConfig !== undefined) object(context.providerConfig, "Operation context providerConfig");
  if (context.environment !== undefined) object(context.environment, "Operation context environment");
  return context;
}
export function validateOperationRequest(value) {
  const request = object(value, "Operation request");
  if (!OPERATION_KINDS.includes(request.operation)) throw new TypeError("Operation request has an unsupported operation.");
  if (typeof request.applicationDirectory !== "string" || !request.applicationDirectory || !path.isAbsolute(request.applicationDirectory)) throw new TypeError("Operation request requires an absolute applicationDirectory.");
  optionalString(request.sourceCommit, "Operation request sourceCommit");
  if (request.environment !== undefined) object(request.environment, "Operation request environment");
  if (["test:live", "deploy", "deployment:status", "deployment:rollback", "migrate:plan", "migrate:apply"].includes(request.operation) && !OPERATION_PROFILES.includes(request.profile)) throw new TypeError("Operation request requires an explicit preview or production profile.");
  if (request.operation === "deploy" && (typeof request.artifactDirectory !== "string" || !path.isAbsolute(request.artifactDirectory))) throw new TypeError("Deployment request requires an absolute artifactDirectory.");
  if (request.operation === "migrate:plan" && request.mode !== undefined && request.mode !== "plan") throw new TypeError("Migration plan request has an invalid mode.");
  if (request.operation === "migrate:apply" && request.mode !== undefined && request.mode !== "apply") throw new TypeError("Migration apply request has an invalid mode.");
  return request;
}
export function createOperationRequest(input) {
  validateOperationRequest(input);
  return Object.freeze({ ...input, environment: input.environment ? Object.freeze({ ...input.environment }) : Object.freeze({}) });
}
export function createOperationContext(input) {
  validateOperationContext(input);
  return Object.freeze({
    operation: input.operation,
    application: Object.freeze({ ...input.application }),
    profile: input.profile ?? null,
    sourceCommit: input.sourceCommit ?? null,
    applicationRoot: input.applicationRoot ?? null,
    provider: input.provider ?? null,
    providerConfig: input.providerConfig ? Object.freeze({ ...input.providerConfig }) : Object.freeze({}),
    environment: input.environment ? Object.freeze({ ...input.environment }) : Object.freeze({})
  });
}
export function validateArtifactDescriptor(value) {
  const artifact = object(value, "Artifact descriptor");
  if (typeof artifact.directory !== "string" || !artifact.directory || !artifact.directory.startsWith("/")) throw new TypeError("Artifact directory must be an absolute path.");
  if (typeof artifact.entry !== "string" || !artifact.entry || artifact.entry.startsWith("/") || artifact.entry.split("/").some(part => part === ".." || part === "")) throw new TypeError("Artifact entry must be a canonical relative path.");
  if (!Array.isArray(artifact.files) || !artifact.files.every(file => typeof file === "string" && file && !file.startsWith("/") && !file.split("/").includes(".."))) throw new TypeError("Artifact files must be canonical relative paths.");
  if (!artifact.files.includes(artifact.entry)) throw new TypeError("Artifact descriptor does not contain its declared entry.");
  optionalString(artifact.checksum, "Artifact checksum");
  return artifact;
}
export function createArtifactDescriptor({ directory, entry, files, checksum = null, metadata = {} }) {
  const artifact = { directory, entry, files: [...files], checksum, metadata: { ...metadata } };
  validateArtifactDescriptor(artifact);
  return Object.freeze({ ...artifact, files: Object.freeze([...artifact.files]), metadata: Object.freeze({ ...artifact.metadata }) });
}
export function validateOperationResult(value) {
  const result = object(value, "Operation result");
  if (typeof result.operationId !== "string" || !result.operationId) throw new TypeError("Operation result requires operationId.");
  if (!OPERATION_KINDS.includes(result.operation)) throw new TypeError("Operation result has an unsupported operation.");
  if (typeof result.applicationId !== "string" || !result.applicationId) throw new TypeError("Operation result requires applicationId.");
  if (result.profile !== null && result.profile !== undefined && !OPERATION_PROFILES.includes(result.profile)) throw new TypeError("Operation result profile is invalid.");
  if (!["success", "failure", "partial"].includes(result.status)) throw new TypeError("Operation result status is invalid.");
  optionalString(result.sourceCommit, "Operation result sourceCommit");
  if (typeof result.startedAt !== "string" || Number.isNaN(Date.parse(result.startedAt)) || typeof result.completedAt !== "string" || Number.isNaN(Date.parse(result.completedAt))) throw new TypeError("Operation result timestamps must be valid date strings.");
  object(result.data, "Operation result data");
  if (!Array.isArray(result.diagnostics)) throw new TypeError("Operation result diagnostics must be an array.");
  for (const diagnostic of result.diagnostics) {
    object(diagnostic, "Operation diagnostic");
    if (typeof diagnostic.code !== "string" || !diagnostic.code || typeof diagnostic.message !== "string" || !diagnostic.message) throw new TypeError("Operation diagnostics require code and message.");
    if (diagnostic.severity !== undefined && !["info", "warning", "error"].includes(diagnostic.severity)) throw new TypeError("Operation diagnostic severity is invalid.");
    if (diagnostic.retryable !== undefined && typeof diagnostic.retryable !== "boolean") throw new TypeError("Operation diagnostic retryable must be a boolean.");
  }
  return result;
}
export async function appendOperationEvent(file, event) {
  if (typeof file !== "string" || !file) throw new TypeError("Operation journal path is required.");
  if (!event || typeof event.operationId !== "string" || !event.operationId || typeof event.status !== "string") throw new TypeError("Operation journal event is invalid.");
  const absolute = path.resolve(file), appRoot = path.dirname(path.dirname(absolute)), relative = path.relative(appRoot, absolute);
  let target = resolveWithin(appRoot, relative, "Operation journal");
  await mkdir(path.dirname(target), { recursive: true });
  target = resolveWithin(appRoot, relative, "Operation journal");
  try {
    const stat = await lstat(target);
    if (stat.isSymbolicLink() || !stat.isFile()) throw new Error("Operation journal must be a regular file.");
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  await appendFile(target, JSON.stringify({ timestamp: new Date().toISOString(), ...event }) + "\n", { encoding: "utf8", mode: 0o600 });
}

export function createOperationResult({ operationId = randomUUID(), operation, application, profile = null, sourceCommit = null, status, startedAt, data = {}, diagnostics = [] }) {
  const result = {
    operationId,
    operation,
    applicationId: application.id,
    profile,
    sourceCommit,
    status,
    startedAt,
    completedAt: new Date().toISOString(),
    data: Object.freeze({ ...data }),
    diagnostics: Object.freeze(diagnostics.map(item => Object.freeze({ ...item })))
  };
  validateOperationResult(result);
  return Object.freeze(result);
}
