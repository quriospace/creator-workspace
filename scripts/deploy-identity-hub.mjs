import { deployApplicationPreview, parseShortcutArguments } from "./lib/workspace-shortcut.mjs";

try {
  const options = parseShortcutArguments(process.argv.slice(2), { allowEnvironmentFile: true });
  const result = await deployApplicationPreview({ application: "identity-hub", ...options });
  if (!result.success) process.exitCode = 1;
} catch (error) {
  process.stderr.write("[deploy-identity-hub] " + error.message + "\n");
  process.exitCode = 1;
}
