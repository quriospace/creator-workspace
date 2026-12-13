import { readFileSync, writeFileSync } from "node:fs";

const namespaceId = process.env.OAUTH_KV_NAMESPACE_ID ?? "";
if (!/^[a-fA-F0-9]{32}$/.test(namespaceId)) {
  throw new Error("OAUTH_KV_NAMESPACE_ID must be a 32-character Cloudflare KV namespace ID.");
}

const config = JSON.parse(readFileSync("wrangler.preview.jsonc", "utf8"));
if (config.name !== "creator-workspace-kit" || config.main !== "./_site/_worker.js") {
  throw new Error("Preview config must target the expected Worker and built entrypoint.");
}
config.previews ??= {};
config.previews.kv_namespaces = [{ binding: "OAUTH_KV", id: namespaceId }];
writeFileSync("wrangler.preview.runtime.jsonc", JSON.stringify(config, null, 2) + "\n");
console.log("Generated Preview runtime config with the Development OAUTH_KV binding.");
