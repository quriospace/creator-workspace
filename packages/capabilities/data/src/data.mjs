const OPERATIONS = new Set(["select", "insert", "update", "delete"]);
function identifier(value) { return typeof value === "string" && /^[a-z][a-z0-9_]{0,62}$/.test(value); }
function requireUser(userId) {
  if (typeof userId !== "string" || !/^[0-9a-f-]{36}$/i.test(userId)) throw new TypeError("A trusted authenticated user is required.");
}
export async function createCapability({ config = {}, services = {} } = {}) {
  const store = services["data.store"];
  if (typeof store !== "function") throw new Error("Data capability requires data.store.");
  const tables = new Set(config.tables || []);
  if (!tables.size || [...tables].some(table => !identifier(table))) throw new Error("Data capability must declare valid allowed tables.");
  async function execute(operation, input = {}) {
    if (!OPERATIONS.has(operation)) throw new TypeError("Unsupported data operation.");
    const { table, userId } = input;
    if (!tables.has(table)) throw new Error("Table is not declared by this application: " + String(table));
    requireUser(userId);
    return store({ ...input, operation, table, userId });
  }
  return Object.freeze({
    id: "data",
    version: "1.0.0",
    services: Object.freeze({
      "data.select": input => execute("select", input),
      "data.insert": input => execute("insert", input),
      "data.update": input => execute("update", input),
      "data.delete": input => execute("delete", input)
    })
  });
}
