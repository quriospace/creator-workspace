export function versionMatches(actual, expected) {
  if (actual === expected) return true;
  if (!expected.startsWith("^")) return false;
  const range = expected.slice(1).split(".").map(Number);
  const found = actual.split(".").map(Number);
  if (range.length !== 3 || found.length !== 3 ||
      [...range, ...found].some(value => !Number.isInteger(value) || value < 0)) return false;
  const [major, minor, patch] = range;
  const [aMajor, aMinor, aPatch] = found;
  if (aMajor !== major) return false;
  if (major > 0) return aMinor > minor || (aMinor === minor && aPatch >= patch);
  if (minor > 0) return aMinor === minor && aPatch >= patch;
  return aMinor === 0 && aPatch === patch;
}

