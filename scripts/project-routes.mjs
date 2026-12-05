export function normalizeProjectRoute(value) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") ||
      value.includes("?") || value.includes("#") || value.includes("\\") || value.includes("..")) {
    throw new Error("Invalid project route: " + value);
  }
  const normalized = value.toLowerCase().replace(/\/+$/, "") || "/";
  if (normalized !== "/" && !/^\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/.test(normalized)) {
    throw new Error("Invalid project route: " + value);
  }
  return normalized;
}
export function assertUniqueProjectRoutes(projects, label = "Projects") {
  const claimed = new Map();
  for (const project of projects) {
    const route = normalizeProjectRoute(project.route ?? project.route_prefix);
    const previous = claimed.get(route);
    if (previous) throw new Error(label + " claim the same normalized route " + route + ": " + previous + " and " + project.id);
    claimed.set(route, project.id);
  }
  return claimed;
}
