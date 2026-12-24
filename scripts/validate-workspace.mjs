import { parseShortcutArguments, validateWorkspace } from "./lib/workspace-shortcut.mjs";

try {
  const options = parseShortcutArguments(process.argv.slice(2), { allowEnvironmentFile: true });
  const result = await validateWorkspace(options);
  if (!result.success) process.exitCode = 1;
} catch (error) {
  process.stderr.write("[validate-workspace] " + error.message + "\n");
  process.exitCode = 1;
}
