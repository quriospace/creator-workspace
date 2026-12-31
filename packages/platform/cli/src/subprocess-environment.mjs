const ALLOWED_SUBPROCESS_ENVIRONMENT_KEYS = Object.freeze([
  "PATH",
  "Path",
  "HOME",
  "USERPROFILE",
  "SystemRoot",
  "SYSTEMROOT",
  "WINDIR",
  "TEMP",
  "TMP",
  "TMPDIR",
  "PATHEXT",
  "ComSpec",
  "CI",
  "GITHUB_ACTIONS",
  "GITHUB_WORKSPACE",
  "RUNNER_TEMP",
  "RUNNER_TOOL_CACHE"
]);

export function createRestrictedSubprocessEnvironment(environment = {}) {
  const restricted = {};
  for (const key of ALLOWED_SUBPROCESS_ENVIRONMENT_KEYS) {
    if (Object.hasOwn(environment, key)) restricted[key] = environment[key];
  }
  return restricted;
}
