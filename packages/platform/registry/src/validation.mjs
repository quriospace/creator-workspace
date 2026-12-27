const VALIDATION_ID = /^[a-z][a-z0-9-]*$/;

export function parseValidationChecks(manifest, relative = "package.json") {
  const declared = manifest.creatorWorkspaceValidation;
  if (declared !== undefined && (!declared || typeof declared !== "object" || Array.isArray(declared) || !Array.isArray(declared.checks))) {
    throw new Error(relative + ": creatorWorkspaceValidation.checks must be an array.");
  }
  const checks = [...(declared?.checks || [])];
  // A package's conventional npm test script is its required unit-test check.
  if (manifest.scripts?.test && !checks.some(check => check?.id === "unit-tests" || check?.script === "test")) {
    checks.unshift({ id: "unit-tests", script: "test", required: true });
  }
  const ids = new Set();
  return Object.freeze(checks.map((check, index) => {
    if (!check || typeof check !== "object" || Array.isArray(check) ||
        typeof check.id !== "string" || !VALIDATION_ID.test(check.id) || ids.has(check.id) ||
        typeof check.script !== "string" || !check.script.trim() || !manifest.scripts?.[check.script] ||
        typeof check.required !== "boolean" ||
        (check.tags !== undefined && (!Array.isArray(check.tags) || !check.tags.every(tag => typeof tag === "string" && VALIDATION_ID.test(tag)) || new Set(check.tags).size !== check.tags.length))) {
      throw new Error(relative + ": invalid validation check at index " + index + "; checks require a unique id, an existing package.json script, a required boolean and optional unique tags.");
    }
    if (!check.required && !(check.tags || []).length) throw new Error(relative + ": optional validation check " + check.id + " must declare at least one tag.");
    ids.add(check.id);
    return Object.freeze({ id: check.id, script: check.script, required: check.required, tags: Object.freeze([...(check.tags || [])]) });
  }));
}

export function selectValidationChecks(record, { tags = [], all = false } = {}) {
  return Object.freeze(record.validation.filter(check => all || check.required || tags.length > 0 && tags.every(tag => check.tags.includes(tag))));
}
