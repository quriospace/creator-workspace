import type { CapabilityModule } from "../../../platform/runtime/contracts.js";

export const capability: CapabilityModule = {
  kind: "capability",
  id: "greeting",
  createServices: ({ capabilities }) => {
    const clock = capabilities.clock as { now: () => string };
    return {
      greet: () => ({
        message: "Hello from the shared greeting capability.",
        generatedAt: clock.now()
      })
    };
  },
  routes: [
    {
      method: "GET",
      path: "/health",
      handler: ({ capabilities }) => Response.json({
        capability: "greeting",
        message: "Hello from the shared greeting capability.",
        generatedAt: (capabilities.clock as { now: () => string }).now()
      })
    }
  ]
};
