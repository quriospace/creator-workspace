import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(root, "dist");
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await cp(path.join(root, "site"), output, { recursive: true });
await build({
  entryPoints: [path.join(root, "worker/index.mjs")],
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  external: ["cloudflare:*", "node:*", "async_hooks", "path"],
  outfile: path.join(output, "_worker.js")
});
await writeFile(path.join(output, ".assetsignore"), "_worker.js\n.assetsignore\n");
process.stdout.write("Built Preview Browser MCP Worker into " + output + "\n");
