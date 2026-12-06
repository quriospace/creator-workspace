const baseUrl = process.env.BROWSER_API_URL ?? "http://127.0.0.1:8788";
const authMode = process.env.BROWSER_API_AUTH_MODE ?? "bearer";
const token = process.env.BROWSER_API_TOKEN;
if (authMode !== "bearer" && authMode !== "none") throw new Error("BROWSER_API_AUTH_MODE must be bearer or none.");
if (authMode === "bearer" && !token) throw new Error("BROWSER_API_TOKEN is required in bearer mode.");

async function request(path, method = "GET", body) {
  const response = await fetch(baseUrl + path, {
    method,
    headers: {
      ...(authMode === "bearer" ? { authorization: "Bearer " + token } : {}),
      "content-type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const value = await response.json().catch(() => ({}));
  return { status: response.status, value };
}

const sessionIds = Array.from({ length: 4 }, () => crypto.randomUUID());

async function operation(sessionId, name, input, state) {
  return request("/sessions/" + sessionId + "/operations", "POST", {
    operation: name,
    input,
    state,
  });
}

try {
  for (const sessionId of sessionIds.slice(0, 3)) {
    const created = await request("/sessions", "POST", { sessionId });
    if (created.status !== 201) throw new Error("Session create failed: " + JSON.stringify(created));
  }

  const overflow = await request("/sessions", "POST", { sessionId: sessionIds[3] });
  if (overflow.status !== 429) {
    throw new Error("Expected provider capacity HTTP 429, received " + overflow.status);
  }

  const navigation = await operation(
    sessionIds[0],
    "page.navigate",
    { url: "https://example.com" },
    { selectedPageIndex: 0, tabOrder: [] },
  );
  if (navigation.status !== 200 || navigation.value.result?.navigated !== true) {
    throw new Error("Browser navigation failed.");
  }

  const isolated = await operation(
    sessionIds[1],
    "page.snapshot",
    {},
    { selectedPageIndex: 0, tabOrder: [] },
  );
  if (isolated.status !== 200 || isolated.value.result?.url !== "about:blank") {
    throw new Error("Separate BrowserContexts did not isolate session pages.");
  }

  const opened = await operation(
    sessionIds[0],
    "tabs.open",
    { url: "about:blank" },
    navigation.value.state,
  );
  if (opened.status !== 200 || opened.value.result?.pageIndex !== 1) {
    throw new Error("Opening a second tab failed.");
  }

  const listed = await operation(sessionIds[0], "tabs.list", {}, opened.value.state);
  if (listed.value.result?.tabs?.length !== 2) throw new Error("Tab listing failed.");

  const screenshot = await operation(sessionIds[0], "page.screenshot", {}, listed.value.state);
  const png = Buffer.from(screenshot.value.result?.data ?? "", "base64");
  if (screenshot.status !== 200 || png.subarray(0, 4).toString("hex") !== "89504e47") {
    throw new Error("PNG screenshot validation failed.");
  }

  console.log(
    "Self-hosted provider acceptance passed: isolated concurrent sessions, provider cap, navigation, tabs, screenshot.",
  );
} finally {
  for (const sessionId of sessionIds.slice(0, 3)) {
    await request("/sessions/" + sessionId, "DELETE").catch(() => undefined);
  }
}
