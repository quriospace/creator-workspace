import { createCapabilityRuntime } from "@creator-workspace/runtime";
import { createCapability as createIdeaTags } from "@creator-workspace/capability-idea-tags";

const capabilities = await createCapabilityRuntime([
  { id: "idea-tags", create: createIdeaTags }
]);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return Response.json(
        { application: "idea-garden", status: "ok", capabilities: capabilities.capabilities.map(item => item.id) },
        { headers: { "cache-control": "no-store" } }
      );
    }
    if (url.pathname === "/api/ideas/tags" && request.method === "POST") {
      try {
        const input = await request.json();
        const tags = await capabilities.invoke("ideas.suggestTags", input);
        return Response.json({ tags }, { headers: { "cache-control": "no-store" } });
      } catch (error) {
        return Response.json({ error: error instanceof Error ? error.message : "Unable to suggest tags." }, { status: 400 });
      }
    }
    return env.ASSETS.fetch(request);
  }
};
