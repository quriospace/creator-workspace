import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(root, "dist");
const publicConfig = {
  identityProvider: {
    url: process.env.IDENTITY_PROVIDER_URL || "",
    publishableKey: process.env.IDENTITY_PROVIDER_PUBLISHABLE_KEY || ""
  },
  turnstileSiteKey: process.env.IDENTITY_TURNSTILE_SITE_KEY || ""
};

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await cp(path.join(root, "site"), output, { recursive: true });
await writeFile(path.join(output, "config.js"), "export default " + JSON.stringify(publicConfig) + ";\n");
await build({
  entryPoints: [path.join(root, "site/app.js")],
  bundle: true,
  format: "esm",
  platform: "browser",
  target: ["es2022"],
  preserveSymlinks: true,
  external: ["./config.js"],
  outfile: path.join(output, "app.js")
});
await writeFile(path.join(output, "build-info.json"), JSON.stringify({ sourceCommit: process.env.SOURCE_COMMIT || null }, null, 2) + "\n");
process.stdout.write("Built the Creator Workspace Identity Hub into " + output + "\n");
