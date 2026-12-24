import { deployApplicationPreview, parseProjectCommandArguments } from "./lib/repository-commands.mjs";

try {
  const options = parseProjectCommandArguments(process.argv.slice(2), { allowEnvironmentFile: true });
  const result = await deployApplicationPreview({ application: "idea-garden", ...options });
  if (!result.success) process.exitCode = 1;
} catch (error) {
  process.stderr.write("[deploy-idea-garden] " + error.message + "\n");
  process.exitCode = 1;
}
