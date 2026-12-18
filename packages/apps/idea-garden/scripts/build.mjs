import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(root, "dist");
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await cp(path.join(root, "site"), output, { recursive: true });
await writeFile(path.join(output, "build-info.json"), JSON.stringify({ sourceCommit: process.env.SOURCE_COMMIT || null }, null, 2) + "\n");
process.stdout.write("Built package Idea Garden into " + output + "\n");
