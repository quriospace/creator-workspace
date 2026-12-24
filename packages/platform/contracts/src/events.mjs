import { randomUUID } from "node:crypto";

function freezeValue(value, seen = new WeakSet()) {
  if (!value || typeof value !== "object" || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) freezeValue(child, seen);
  return Object.freeze(value);
}

export function createPlatformEvent({ type, source, operationId = null, correlationId = operationId, timestamp = new Date().toISOString(), data = {} } = {}) {
  if (typeof type !== "string" || !/^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)+$/.test(type)) throw new TypeError("Platform event type must be a namespaced event name.");
  if (typeof source !== "string" || !source.trim()) throw new TypeError("Platform event source is required.");
  if (operationId !== null && (typeof operationId !== "string" || !operationId)) throw new TypeError("Platform event operationId must be a non-empty string or null.");
  if (correlationId !== null && (typeof correlationId !== "string" || !correlationId)) throw new TypeError("Platform event correlationId must be a non-empty string or null.");
  if (typeof timestamp !== "string" || Number.isNaN(Date.parse(timestamp))) throw new TypeError("Platform event timestamp must be a valid date string.");
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new TypeError("Platform event data must be an object.");
  return Object.freeze({ eventId: randomUUID(), type, source, operationId, correlationId, timestamp, data: freezeValue(structuredClone(data)) });
}

/** A scoped event channel with ordered, awaited delivery and explicit lifecycle. */
export function createPlatformEventBus() {
  const listeners = new Set();
  let closed = false;
  return Object.freeze({
    subscribe(listener) {
      if (closed) throw new Error("Platform event bus is closed.");
      if (typeof listener !== "function") throw new TypeError("Platform event listener must be a function.");
      listeners.add(listener);
      let active = true;
      return () => { if (active) { active = false; listeners.delete(listener); } };
    },
    async publish(input) {
      if (closed) throw new Error("Platform event bus is closed.");
      const event = createPlatformEvent(input);
      for (const listener of [...listeners]) await listener(event);
      return event;
    },
    close() { closed = true; listeners.clear(); },
    get closed() { return closed; }
  });
}

export async function publishPlatformEvent(bus, input) {
  if (bus === undefined || bus === null) return null;
  if (typeof bus.publish !== "function") throw new TypeError("events must be a platform event bus.");
  return bus.publish(input);
}
