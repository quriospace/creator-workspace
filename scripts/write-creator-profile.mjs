#!/usr/bin/env node
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const [mode, outputPath] = process.argv.slice(2);
if (!["preview", "production"].includes(mode) || !outputPath) {
  console.error("Usage: node scripts/write-creator-profile.mjs <preview|production> <output-path>");
  process.exit(2);
}

const defaults = {
  schema_version: 1,
  display_name: "Your name",
  tagline: "A collection of projects, experiments and ideas — made one curious step at a time.",
  bio: "This space is for trying ideas, learning by doing and turning small sparks of curiosity into things you can explore.",
  location: ""
};

function readPublicValue(key, fallback, maxLength) {
  const value = (process.env[key] ?? "").trim();
  if (!value) return fallback;
  if (value.length > maxLength || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new Error(key + " must be at most " + maxLength + " characters and contain no control characters.");
  }
  return value;
}

// Preview mode deliberately ignores the environment, even if CREATOR_* values
// happen to exist on the runner. Production values are public portfolio content.
const profile = mode === "preview" ? defaults : {
  schema_version: 1,
  display_name: readPublicValue("CREATOR_DISPLAY_NAME", defaults.display_name, 80),
  tagline: readPublicValue("CREATOR_TAGLINE", defaults.tagline, 180),
  bio: readPublicValue("CREATOR_BIO", defaults.bio, 600),
  location: readPublicValue("CREATOR_LOCATION", defaults.location, 80)
};

mkdirSync(path.dirname(outputPath), { recursive: true });
writeFileSync(outputPath, JSON.stringify(profile, null, 2) + "\n", "utf8");
console.log("Wrote " + mode + " creator profile (values not logged).");
