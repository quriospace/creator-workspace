import { deployApplicationPreview, parseShortcutArguments } from "./lib/workspace-shortcut.mjs";

try {
  const options = parseShortcutArguments(process.argv.slice(2), { allowEnvironmentFile: true });
  const result = await deployApplicationPreview({ application: "idea-garden", ...options });
  if (!result.success) process.exitCode = 1;
} catch (error) {
  process.stderr.write("[deploy-idea-garden] " + error.message + "\n");
  process.exitCode = 1;
}
