export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return Response.json(
        { application: "idea-garden", status: "ok" },
        { headers: { "cache-control": "no-store" } }
      );
    }
    return env.ASSETS.fetch(request);
  }
};
