import { readFileSync } from "node:fs";
import path from "node:path";

const pathFields = [
  "artifactDir", "workingDirectory", "wranglerConfigPath",
  "projectArtifactDir", "projectSourceDir", "workerEntryPoint", "outputDir"
];

export function readConfig(file) {
  if (!file) throw new Error("Pass --config <path>.");
  const absolute = path.resolve(file);
  const base = path.dirname(absolute);
  const value = JSON.parse(readFileSync(absolute, "utf8"));
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Deployment config must be a JSON object.");
  }
  for (const field of pathFields) {
    if (value[field] === undefined) continue;
    if (typeof value[field] !== "string" || !value[field].trim()) {
      throw new Error("Invalid config path: " + field);
    }
    value[field] = path.isAbsolute(value[field]) ? path.normalize(value[field]) : path.resolve(base, value[field]);
  }
  if (value.protectedPaths !== undefined) {
    if (!Array.isArray(value.protectedPaths) || value.protectedPaths.some(item => typeof item !== "string" || !item.trim())) {
      throw new Error("Config protectedPaths must be an array of non-empty paths.");
    }
    value.protectedPaths = value.protectedPaths.map(item => path.isAbsolute(item) ? path.normalize(item) : path.resolve(base, item));
  }
  return { ...value, configPath: absolute };
}

export function requireProjectConfig(config, modes) {
  if (!config || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(config.projectId ?? "")) {
    throw new Error("Config projectId is invalid.");
  }
  if (!modes.includes(config.buildType)) throw new Error("Config buildType is invalid.");
  return config;
}

export function requireAbsolutePaths(config, keys) {
  for (const key of keys) {
    if (typeof config[key] !== "string" || !path.isAbsolute(config[key])) {
      throw new Error("Programmatic config field must be an absolute path: " + key);
    }
  }
  return config;
}

export function parseConfigArg(argv = process.argv.slice(2)) {
  const i = argv.indexOf("--config");
  if (i < 0 || !argv[i + 1] || argv.length !== 2) throw new Error("Usage: <command> --config <path>.");
  return readConfig(argv[i + 1]);
}
