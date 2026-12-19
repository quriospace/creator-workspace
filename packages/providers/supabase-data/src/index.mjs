import { createClient } from "@supabase/supabase-js";

function assertIdentifier(value, label) {
  if (typeof value !== "string" || !/^[a-z][a-z0-9_]{0,62}$/.test(value)) throw new TypeError("Invalid " + label + ".");
  return value;
}
function requireUser(userId) {
  if (typeof userId !== "string" || !/^[0-9a-f-]{36}$/i.test(userId)) throw new TypeError("A trusted authenticated user ID is required.");
}

export function createSupabaseDataService({ url, serviceRoleKey, schema = "public", fetcher = fetch } = {}) {
  if (typeof url !== "string" || !/^https:\/\//.test(url)) throw new TypeError("A valid Supabase project URL is required.");
  if (typeof serviceRoleKey !== "string" || !serviceRoleKey.trim()) throw new TypeError("The server-only Supabase service role key is required.");
  assertIdentifier(schema, "database schema");
  const client = createClient(url, serviceRoleKey, {
    db: { schema },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fetcher, headers: { "x-creator-workspace": "provider-supabase-data" } }
  });

  return async function dataStore({ operation, table, userId, values, filters = {}, id, columns = "*", orderBy = "created_at", ascending = false, limit = 100, onConflict } = {}) {
    assertIdentifier(table, "table name");
    requireUser(userId);
    if (!filters || typeof filters !== "object" || Array.isArray(filters)) throw new TypeError("Filters must be an object.");
    const source = client.schema(schema).from(table);
    if (operation === "select") {
      if (typeof columns !== "string" || !columns.trim() || columns.length > 500) throw new TypeError("Invalid selected columns.");
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new TypeError("Select limit must be between 1 and 100.");
      if (typeof ascending !== "boolean") throw new TypeError("Ascending must be a boolean.");
      assertIdentifier(orderBy, "order column");
      let query = source.select(columns).eq("user_id", userId).order(orderBy, { ascending }).limit(limit);
      for (const [key, value] of Object.entries(filters)) {
        assertIdentifier(key, "filter column");
        if (value === null) query = query.is(key, null);
        else if (["string", "number", "boolean"].includes(typeof value)) query = query.eq(key, value);
        else throw new TypeError("Unsupported filter value.");
      }
      const { data, error } = await query;
      if (error) throw new Error("Database read failed: " + error.code);
      return data || [];
    }
    if (operation === "insert") {
      const rows = Array.isArray(values) ? values : [values];
      if (!rows.length || rows.length > 50 || rows.some(row => !row || typeof row !== "object" || Array.isArray(row))) throw new TypeError("Insert requires between 1 and 50 object rows.");
      const owned = rows.map(row => ({ ...row, user_id: userId }));
      if (onConflict !== undefined && (typeof onConflict !== "string" || !onConflict.length || onConflict.length > 256)) throw new TypeError("Invalid upsert conflict columns.");
      const query = onConflict
        ? source.upsert(owned, { onConflict: onConflict.split(",").map(value => assertIdentifier(value, "conflict column")).join(","), ignoreDuplicates: true })
        : source.insert(owned);
      const { data, error } = await query.select();
      if (error) throw new Error("Database insert failed: " + error.code);
      return data || [];
    }
    if (operation === "update") {
      if (typeof id !== "string" || !id || !values || typeof values !== "object" || Array.isArray(values) || !Object.keys(values).length || ["user_id", "id", "created_at"].some(key => Object.hasOwn(values, key))) throw new TypeError("Invalid update request.");
      for (const key of Object.keys(values)) assertIdentifier(key, "update column");
      const { data, error } = await source.update(values).eq("user_id", userId).eq("id", id).select();
      if (error) throw new Error("Database update failed: " + error.code);
      return data || [];
    }
    if (operation === "delete") {
      let query = source.delete().eq("user_id", userId);
      if (typeof id === "string" && id) query = query.eq("id", id);
      else {
        const entries = Object.entries(filters);
        if (!entries.length) throw new TypeError("A row ID or scoped filters are required for delete.");
        for (const [key, value] of entries) {
          assertIdentifier(key, "filter column");
          if (value === null) query = query.is(key, null);
          else if (["string", "number", "boolean"].includes(typeof value)) query = query.eq(key, value);
          else throw new TypeError("Unsupported delete filter value.");
        }
      }
      const { data, error } = await query.select("*");
      if (error) throw new Error("Database delete failed: " + error.code);
      return data || [];
    }
    throw new TypeError("Unsupported data operation.");
  };
}

export function createRuntimeServices({ config = {}, env = {}, fetcher = fetch } = {}) {
  const envName = value => typeof value === "string" && /^[A-Z][A-Z0-9_]*$/.test(value);
  if (!envName(config.urlEnv) || !envName(config.serviceRoleKeyEnv) || typeof config.schema !== "string" || !/^[a-z][a-z0-9_]{0,62}$/.test(config.schema)) {
    throw new TypeError("Supabase Data runtime configuration requires urlEnv, serviceRoleKeyEnv and a valid schema.");
  }
  let store;
  const dataStore = async input => {
    if (!store) store = createSupabaseDataService({ url: env[config.urlEnv], serviceRoleKey: env[config.serviceRoleKeyEnv], schema: config.schema, fetcher });
    return store(input);
  };
  return Object.freeze({ "data.store": dataStore });
}
