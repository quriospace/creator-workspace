#!/usr/bin/env node
import path from "node:path";
import { fileURLToPath } from "node:url";
import { projectOutputPaths } from "./build-output-paths.mjs";
import { deployPreview } from "@creator-workspace/platform/deployment/preview";
import { deployProduction } from "@creator-workspace/platform/deployment/production";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [mode, id] = process.argv.slice(2);
if (!["preview", "production"].includes(mode) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id ?? "")) throw new Error("Usage: deploy-project.mjs <preview|production> <project-id>.");
const config = { projectId: id, buildType: mode, workingDirectory: root, wranglerConfigPath: path.join(projectOutputPaths(id).deployment, mode === "preview" ? "wrangler.preview.jsonc" : "wrangler.jsonc") };
if (mode === "preview") deployPreview(config); else deployProduction(config);
