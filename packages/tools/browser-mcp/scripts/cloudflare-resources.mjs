export async function cloudflareRequest({ token, accountId, path, method = "GET", body, fetcher = fetch }) {
  const response = await fetcher("https://api.cloudflare.com/client/v4/accounts/" + accountId + path, {
    method,
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  if (response.status === 404) return { notFound: true, result: null };
  let payload;
  try { payload = await response.json(); } catch { throw new Error("Cloudflare API returned invalid JSON."); }
  if (!response.ok || payload.success !== true) {
    const detail = Array.isArray(payload.errors) ? payload.errors.map(x => x.message).join("; ") : "unknown API error";
    throw new Error("Cloudflare API request failed: " + detail);
  }
  return { notFound: false, result: payload.result };
}
export async function findKvNamespace({ token, accountId, title, fetcher = fetch }) {
  for (let page = 1; page <= 20; page++) {
    const response = await cloudflareRequest({ token, accountId, path: "/storage/kv/namespaces?per_page=100&page=" + page, fetcher });
    const items = response.result || [];
    const found = items.find(item => item.title === title);
    if (found) return found;
    if (items.length < 100) return null;
  }
  throw new Error("Cloudflare KV namespace listing exceeded the pagination safety limit.");
}
export async function ensureKvNamespace({ token, accountId, title, fetcher = fetch }) {
  const existing = await findKvNamespace({ token, accountId, title, fetcher });
  if (existing) return existing;
  const created = await cloudflareRequest({ token, accountId, path: "/storage/kv/namespaces", method: "POST", body: { title }, fetcher });
  if (!created.result?.id) throw new Error("Cloudflare did not return an ID for the new KV namespace.");
  return created.result;
}
export async function deleteWorkerScript({ token, accountId, name, fetcher = fetch }) {
  const result = await cloudflareRequest({ token, accountId, path: "/workers/scripts/" + encodeURIComponent(name), method: "DELETE", fetcher });
  return !result.notFound;
}
export async function deleteKvNamespace({ token, accountId, title, fetcher = fetch }) {
  const namespace = await findKvNamespace({ token, accountId, title, fetcher });
  if (!namespace) return false;
  const result = await cloudflareRequest({ token, accountId, path: "/storage/kv/namespaces/" + encodeURIComponent(namespace.id), method: "DELETE", fetcher });
  return !result.notFound;
}
