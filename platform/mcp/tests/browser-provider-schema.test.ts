import assert from "node:assert/strict";
import test from "node:test";

import { createBrowserToolProvider } from "../src/browser-provider.js";

test("browser MCP schemas declare required arguments for each operation", () => {
  const provider = createBrowserToolProvider([]);
  const schemas = new Map(provider.tools.map((tool) => [tool.name, tool.inputSchema.required ?? []]));

  const expected: Record<string, string[]> = {
    browser_session_create: [],
    browser_session_status: ["sessionId"],
    browser_session_reset: ["sessionId"],
    browser_session_close: ["sessionId"],
    browser_tabs_list: ["sessionId"],
    browser_tab_open: ["sessionId"],
    browser_tab_select: ["sessionId", "pageIndex"],
    browser_tab_close: ["sessionId", "pageIndex"],
    browser_navigate: ["sessionId", "url"],
    browser_navigate_back: ["sessionId"],
    browser_reload: ["sessionId"],
    browser_snapshot: ["sessionId"],
    browser_screenshot: ["sessionId"],
    browser_click: ["sessionId", "selector"],
    browser_type: ["sessionId", "selector", "text"],
    browser_press_key: ["sessionId", "key"],
    browser_select_option: ["sessionId", "selector", "value"],
    browser_wait_for: ["sessionId"],
  };

  for (const [name, required] of Object.entries(expected)) {
    assert.deepEqual(schemas.get(name), required, name);
  }
});
