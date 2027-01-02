import { randomUUID } from "node:crypto";

function freezeValue(value, seen = new WeakSet()) {
  if (!value || typeof value !== "object" || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) freezeValue(child, seen);
  return Object.freeze(value);
}

export function createPlatformEvent({
  type,
  source,
  operationId = null,
  correlationId = operationId,
  taskId = null,
  parentTaskId = null,
  timestamp = new Date().toISOString(),
  data = {}
} = {}) {
  if (typeof type !== "string" || !/^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)+$/.test(type)) {
    throw new TypeError("Platform event type must be a namespaced event name.");
  }
  if (typeof source !== "string" || !source.trim()) throw new TypeError("Platform event source is required.");
  for (const [name, value] of [["operationId", operationId], ["correlationId", correlationId], ["taskId", taskId], ["parentTaskId", parentTaskId]]) {
    if (value !== null && (typeof value !== "string" || !value)) {
      throw new TypeError("Platform event " + name + " must be a non-empty string or null.");
    }
  }
  if (parentTaskId && !taskId) throw new TypeError("A parent task requires a task ID.");
  if (taskId && taskId === parentTaskId) throw new TypeError("A task cannot be its own parent.");
  if (typeof timestamp !== "string" || Number.isNaN(Date.parse(timestamp))) throw new TypeError("Platform event timestamp must be a valid date string.");
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new TypeError("Platform event data must be an object.");
  return Object.freeze({
    eventId: randomUUID(), type, source, operationId, correlationId, taskId, parentTaskId,
    timestamp, data: freezeValue(structuredClone(data))
  });
}
