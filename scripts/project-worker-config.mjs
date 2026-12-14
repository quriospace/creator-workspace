export function projectWorkerName(id) {
  if (typeof id !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw new Error("Invalid project ID: " + id);
  const name = "creator-" + id;
  if (name === "creator-workspace-kit") throw new Error("Project ID collides with the reserved workspace Worker name.");
  if (name.length > 63) throw new Error("Project Worker name exceeds Cloudflare's DNS label limit: " + name);
  return name;
}

export function projectWorkerConfig(id, mode) {
  if (!["preview", "production"].includes(mode)) throw new Error("Invalid Worker mode: " + mode);
  const config = {
    "$schema": "node_modules/wrangler/config-schema.json",
    name: projectWorkerName(id),
    main: "./_worker.js",
    compatibility_date: "2026-11-29",
    workers_dev: true,
    previews: {},
    assets: {
      directory: "./assets",
      binding: "ASSETS",
      not_found_handling: "404-page",
      run_worker_first: ["/*"]
    }
  };
  if (mode === "preview") {
    config.previews = {
      ai: { binding: "AI" },
      vars: { AI_ENABLED: "true", AI_MODEL: "@cf/meta/llama-3.1-8b-instruct-fast" }
    };
  }
  return config;
}
