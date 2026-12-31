const PACKAGE_NAME = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
const SEMVER = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

function dependencyMap(value, label) {
  if (value === undefined) return;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(label + " must be an object.");
  }
  for (const [name, range] of Object.entries(value)) {
    if (!PACKAGE_NAME.test(name) || typeof range !== "string" || !range.trim()) {
      throw new TypeError(label + " must map valid package names to non-empty version ranges.");
    }
  }
}

/** Validate the package-level manifest contract independently of workspace discovery. */
export function validatePackageManifest(manifest) {
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    throw new TypeError("Package package.json must contain an object.");
  }
  if (typeof manifest.name !== "string" || !PACKAGE_NAME.test(manifest.name)) {
    throw new TypeError("Package package.json must declare a valid npm package name.");
  }
  if (typeof manifest.version !== "string" || !SEMVER.test(manifest.version)) {
    throw new TypeError("Package " + manifest.name + " must declare a valid semantic version.");
  }
  if (manifest.scripts !== undefined) {
    if (!manifest.scripts || typeof manifest.scripts !== "object" || Array.isArray(manifest.scripts) ||
        Object.entries(manifest.scripts).some(([name, command]) => !name.trim() || typeof command !== "string" || !command.trim())) {
      throw new TypeError("Package " + manifest.name + " scripts must map names to non-empty commands.");
    }
  }
  for (const field of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) {
    dependencyMap(manifest[field], "Package " + manifest.name + " " + field);
  }
  return manifest;
}
