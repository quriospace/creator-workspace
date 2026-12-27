import { createPlatformEvent } from "@creator-workspace/platform-contracts";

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
