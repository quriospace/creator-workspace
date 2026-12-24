import { appendFile, lstat, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

function parseArgs(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (!["--directory", "--platform-ref"].includes(key)) throw new Error("Unknown option: " + key);
    const value = argv[++index];
    if (!value || value.startsWith("--")) throw new Error(key + " requires a value.");
    options[key.slice(2)] = value;
  }
  if (!options.directory || !options["platform-ref"]) throw new Error("--directory and --platform-ref are required.");
  return options;
}

async function readRegularJson(file) {
  const stat = await lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error("Expected a regular file: " + file);
  return JSON.parse(await readFile(file, "utf8"));
}

/** Validate an independent app checkout before adding it to the platform workspace. */
export async function prepareIndependentApp({ directory, platformRef }) {
  if (typeof platformRef !== "string" || !/^[0-9a-f]{40}$/i.test(platformRef)) {
    throw new Error("The platform ref must be a full commit SHA.");
  }
  const root = path.resolve(directory);
  const config = await readRegularJson(path.join(root, ".creator-platform.json"));
  if (config.repository !== "quriospace/creator-workspace") {
    throw new Error("Unsupported Creator Workspace repository.");
  }
  if (typeof config.ref !== "string" || !/^[0-9a-f]{40}$/i.test(config.ref)) {
    throw new Error(".creator-platform.json must pin a full platform commit SHA.");
  }
  if (config.ref !== platformRef) {
    throw new Error("The reusable workflow platform_ref must match .creator-platform.json ref.");
  }
  if (typeof config.appId !== "string" || !/^[a-z][a-z0-9-]{1,48}$/.test(config.appId)) {
    throw new Error(".creator-platform.json contains an invalid appId.");
  }
  const manifest = await readRegularJson(path.join(root, "package.json"));
  if (manifest.creatorWorkspace?.contractVersion !== 2 || manifest.creatorWorkspace?.id !== config.appId) {
    throw new Error("The application must implement contract v2 and its ID must match .creator-platform.json.");
  }
  return Object.freeze({ appId: config.appId, platformRef: config.ref });
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const result = await prepareIndependentApp({
    directory: options.directory,
    platformRef: options["platform-ref"]
  });
  const output = "app_id=" + result.appId + "\nplatform_ref=" + result.platformRef + "\n";
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, output, "utf8");
  else process.stdout.write(output);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    process.stderr.write("[cw] " + (error?.message || String(error)) + "\n");
    process.exitCode = 1;
  });
}
