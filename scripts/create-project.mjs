#!/usr/bin/env node
import { cp, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

const [id, title, summary, category = "creative", starterType = "react-vite"] = process.argv.slice(2);
const fail = message => { console.error(message); process.exit(1); };
if (!id || !title || !summary) fail('Usage: node scripts/create-project.mjs <slug> "title" "summary" [category] [react-vite|static-site]');
if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) fail("Invalid project slug.");
if (!["react-vite", "static-site"].includes(starterType)) fail("Starter must be react-vite or static-site.");

const root = process.cwd();
const destination = path.join(root, "projects", id);
const starter = path.join(root, "starter", starterType);
try {
  await readFile(path.join(destination, "project.json"));
  fail("Project already exists.");
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

const registryFile = path.join(root, "projects/index.json");
const registry = JSON.parse(await readFile(registryFile, "utf8"));
if (registry.projects.some(project => project.id === id)) fail("Project already registered.");
await cp(starter, destination, { recursive: true });

const today = new Date().toISOString().slice(0, 10);
const metadata = {
  schema_version: 1,
  id,
  title,
  summary,
  category,
  status: "building",
  current_version: "0.1.0",
  created_at: today,
  updated_at: today,
  framework: starterType,
  server_entry: "server/index.ts",
  features: { turnstile: true, login: false, anonymous_login: false },
  capabilities: []
};
await writeFile(path.join(destination, "project.json"), JSON.stringify(metadata, null, 2) + "\n");

const documents = {
  "README.md": [
    "# " + title,
    "",
    summary,
    "",
    "## Build independently",
    "",
    "This project owns its source, dependencies, build command, UI, API and tests. Run `npm install` and `npm run build` here. React/Vite projects can also run `npm run typecheck`. The build emits a portable `dist/` artifact containing the browser application, `project.json` and compiled `server.js`. The workspace assembler consumes that artifact; it does not compile this project's source.",
    "",
    "## Deploy this project",
    "",
    "Run `npm run build:worker:preview` or `npm run build:worker:production` to build only this project Worker. In a trusted deployment job, invoke `platform:deploy:preview` or `platform:deploy:production` after validating the artifact. Project scripts delegate to those same platform commands. Deployment commands use the private local `@creator-workspace/platform` package and currently require this workspace checkout; application builds do not depend on it.",
    "",
    "## Project conventions",
    "",
    "- Keep implementation, assets, tests and dependencies inside this project.",
    "- Keep `project.json` identity, version, framework, route and capability pins current.",
    "- Keep `wrangler.jsonc` and `wrangler.preview.jsonc` project-owned; do not generate Worker configuration.",
    "- Opt into reusable capabilities with exact ID, version and immutable tag pins.",
    "- Turnstile is enabled by default; set features.turnstile to false only to opt out.",
    "- Login and anonymous login are disabled by default; opt in independently with features.login and features.anonymous_login.",
    "- Do not import another project or capability through relative source paths.",
    "- Record meaningful work in `PROGRESS.md` and user-visible changes in `CHANGELOG.md`.",
    "- Read `BROWSER_VERIFICATION.md` before changing browser-visible behaviour."
  ].join("\n") + "\n",
  "CHANGELOG.md": [
    "# Changelog",
    "",
    "## 0.1.0",
    "- Initial project scaffold."
  ].join("\n") + "\n",
  "PROGRESS.md": [
    "# Progress",
    "",
    "## Current state",
    "Building",
    "",
    "## Current version",
    "0.1.0",
    "",
    "## What works",
    "- Standard project scaffold and independent build contract.",
    "",
    "## What remains",
    "- Define and implement the first useful outcome.",
    "",
    "## Known issues",
    "- None recorded.",
    "",
    "## Next step",
    "Build the smallest useful version and verify it in a browser.",
    "",
    "## Decisions",
    "- Keep implementation appropriate to the selected starter.",
    "- Keep project dependencies and source boundaries independent."
  ].join("\n") + "\n",
  "BROWSER_VERIFICATION.md": [
    "# Browser verification",
    "",
    "Read `governance/PLAYWRIGHT.md` for workspace browser tooling and safety guidance.",
    "",
    "## Before changing the app",
    "- Inspect the current implementation and reproduce reported behaviour where practical.",
    "- Identify observable outcomes for the requested change.",
    "",
    "## After changing the app",
    "- Exercise the changed behaviour in an interactive browser when one is available.",
    "- Check relevant loading, empty and error states, responsive layout, keyboard access and console/network errors.",
    "- Repeat the affected flow after fixes.",
    "",
    "## Reporting",
    "- Record the browser, environment, actions and observed results.",
    "- Distinguish interactive browser checks from automated tests and build/typecheck results.",
    "- Never claim a check passed unless its result was observed.",
    "- Use synthetic data and never test against Production."
  ].join("\n") + "\n"
};
for (const [name, content] of Object.entries(documents)) {
  await writeFile(path.join(destination, name), content);
}

async function substitute(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await substitute(file);
    } else {
      let content = await readFile(file, "utf8");
      for (const [key, value] of Object.entries({
        PROJECT_ID: id,
        PROJECT_TITLE: title,
        PROJECT_SUMMARY: summary,
        PROJECT_CATEGORY: category,
        CREATED_AT: today
      })) content = content.replaceAll("{{" + key + "}}", value);
      await writeFile(file, content);
    }
  }
}
await substitute(destination);

registry.projects.push({ id, title, current_version: "0.1.0" });
registry.projects.sort((a, b) => a.id.localeCompare(b.id));
await writeFile(registryFile, JSON.stringify(registry, null, 2) + "\n");
console.log("Created " + id + " from " + starterType + " with the standard project files.");
