import assert from "node:assert/strict";
import test from "node:test";

import { executeBrowserOperation } from "../operations.js";

class FakePage {
  marker?: string;
  address = "about:blank";
  closed = false;

  async evaluate(script: string) {
    if (script.includes("window[Symbol.for") && script.includes("=")) {
      const match = script.match(/=\s*(".*?");/);
      if (match) this.marker = JSON.parse(match[1]);
    }
    return this.marker;
  }

  async addInitScript() {}
  async title() { return this.address === "about:blank" ? "Blank" : this.address; }
  url() { return this.address; }
  async goto(url: string) { this.address = url; return { status: () => 200 }; }
  async close() { this.closed = true; }
  async screenshot() { return Buffer.from([137, 80, 78, 71]); }
  async reload() {}
  async goBack() { return null; }

  locator() {
    return {
      first: () => ({
        click: async () => undefined,
        fill: async () => undefined,
        selectOption: async (value: string) => value,
        waitFor: async () => undefined,
        innerText: async () => "page text",
      }),
    };
  }

  getByText() {
    return { first: () => ({ waitFor: async () => undefined }) };
  }

  keyboard = { press: async () => undefined };
}

class FakeContext {
  items: FakePage[] = [new FakePage()];

  pages() { return this.items.filter((page) => !page.closed); }

  async newPage() {
    const page = new FakePage();
    this.items.push(page);
    return page;
  }
}

const initialState = () => ({ selectedPageIndex: 0, tabOrder: [] as string[] });

test("shared operations preserve tab identity when provider page enumeration changes", async () => {
  const context = new FakeContext();
  const first = await executeBrowserOperation(context, "tabs.list", {}, initialState());
  const opened = await executeBrowserOperation(context, "tabs.open", { url: "https://example.com" }, first.state);

  assert.deepEqual(opened.result, { pageIndex: 1, url: "https://example.com" });

  context.items.reverse();
  const listed = await executeBrowserOperation(context, "tabs.list", {}, opened.state);
  assert.deepEqual(
    (listed.result as any).tabs.map((tab: any) => tab.url),
    ["about:blank", "https://example.com"],
  );

  const closed = await executeBrowserOperation(context, "tabs.close", { pageIndex: 1 }, listed.state);
  assert.equal((closed.result as any).closed, 1);
  assert.equal(closed.state.tabOrder.length, 1);
});

test("shared operations reject unsafe URL schemes and invalid tab indexes", async () => {
  const context = new FakeContext();

  await assert.rejects(
    () => executeBrowserOperation(context, "page.navigate", { url: "file:///etc/passwd" }, initialState()),
    /HTTP or HTTPS/,
  );
  await assert.rejects(
    () => executeBrowserOperation(context, "tabs.select", { pageIndex: 4 }, initialState()),
    /Tab was not found/,
  );
});

test("page operations reject an explicit missing index without touching the selected tab", async () => {
  const context = new FakeContext();
  const page = context.pages()[0];
  const operations = [
    ["page.navigate", { url: "https://wrong.example", pageIndex: 2 }],
    ["page.click", { selector: "#submit", pageIndex: 2 }],
    ["page.type", { selector: "#input", text: "wrong", pageIndex: 2 }],
    ["page.press", { key: "Enter", pageIndex: 2 }],
    ["page.reload", { pageIndex: 2 }],
    ["page.snapshot", { pageIndex: 2 }],
    ["page.screenshot", { pageIndex: 2 }],
  ] as const;

  for (const [operation, input] of operations) {
    await assert.rejects(
      () => executeBrowserOperation(context, operation, input, initialState()),
      /Tab was not found/,
      operation,
    );
  }
  assert.equal(page.url(), "about:blank");
});

test("shared operations enforce the tab cap and preserve screenshot output", async () => {
  const context = new FakeContext();
  let state = initialState();

  for (let index = 1; index < 10; index += 1) {
    state = (await executeBrowserOperation(context, "tabs.open", {}, state)).state;
  }

  await assert.rejects(
    () => executeBrowserOperation(context, "tabs.open", {}, state),
    /tab limit/,
  );

  const screenshot = await executeBrowserOperation(context, "page.screenshot", {}, state);
  assert.equal((screenshot.result as any).mimeType, "image/png");
});

