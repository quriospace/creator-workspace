import { parseProjectCommandArguments, validateRepository } from "./lib/repository-commands.mjs";

try {
  const options = parseProjectCommandArguments(process.argv.slice(2), { allowEnvironmentFile: true });
  const result = await validateRepository(options);
  if (!result.success) process.exitCode = 1;
} catch (error) {
  process.stderr.write("[validate-repository] " + error.message + "\n");
  process.exitCode = 1;
}
