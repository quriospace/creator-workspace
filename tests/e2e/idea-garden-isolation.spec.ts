import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

const SUPABASE_URL = "https://test-project.supabase.co";
const PROJECT_REF = "test-project";
const USERS = {
  a: { id: "11111111-1111-4111-8111-111111111111", token: "playwright-user-a-token" },
  b: { id: "22222222-2222-4222-8222-222222222222", token: "playwright-user-b-token" }
} as const;

type GardenRow = {
  id: string;
  app_id: string;
  owner_id: string;
  record_key: string;
  payload: { title: string; description: string; status: string };
  created_at: string;
  updated_at: string;
};

function mockSession(userId: string, token: string) {
  const user = {
    id: userId,
    aud: "authenticated",
    role: "authenticated",
    email: "",
    phone: "",
    app_metadata: { provider: "anonymous", providers: ["anonymous"] },
    user_metadata: {},
    identities: [],
    created_at: "2026-01-01T00:00:00.000Z",
    is_anonymous: true
  };
  return {
    access_token: token,
    refresh_token: "refresh-" + token,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user
  };
}

async function installSupabaseMock(
  context: BrowserContext,
  user: (typeof USERS)[keyof typeof USERS],
  sharedRows: GardenRow[]
) {
  const session = mockSession(user.id, user.token);
  await context.addInitScript(({ storageKey, value }) => {
    localStorage.setItem(storageKey, JSON.stringify(value));
  }, { storageKey: "sb-" + PROJECT_REF + "-auth-token", value: session });

  await context.route("**/api/learning-assistant/status", async route => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ available: true, tasks: ["explain", "summarize", "practice", "tutor"] })
    });
  });

  await context.route(SUPABASE_URL + "/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS",
      "access-control-allow-headers": "*",
      "content-type": "application/json"
    };
    const json = (body: unknown, status = 200) => route.fulfill({
      status, headers, body: JSON.stringify(body)
    });
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers });
      return;
    }
    if (url.pathname === "/auth/v1/user") {
      await json(session.user);
      return;
    }
    if (url.pathname.endsWith("/app_memberships")) {
      if (request.method() === "GET") {
        await json([{ app_id: "idea-garden" }]);
        return;
      }
      if (request.method() === "POST") {
        await route.fulfill({ status: 201, headers, body: "" });
        return;
      }
    }
    if (url.pathname.endsWith("/app_records")) {
      if (request.method() === "GET") {
        const ownerFilter = url.searchParams.get("owner_id") || "";
        const ownerId = ownerFilter.replace(/^eq\./, "");
        await json(sharedRows.filter(row =>
          row.app_id === "idea-garden" && row.owner_id === user.id &&
          (!ownerId || ownerId === user.id)
        ).sort((a, b) => b.created_at.localeCompare(a.created_at)));
        return;
      }
      if (request.method() === "POST") {
        const body = request.postDataJSON() as Omit<GardenRow, "id" | "owner_id" | "created_at" | "updated_at">;
        const now = new Date().toISOString();
        sharedRows.push({
          ...body,
          id: "record-" + (sharedRows.length + 1),
          owner_id: user.id,
          created_at: now,
          updated_at: now
        });
        await route.fulfill({ status: 201, headers, body: "" });
        return;
      }
    }
    await json({ message: "Unexpected mocked Supabase request: " + request.method() + " " + url.pathname }, 500);
  });
}

async function openGarden(browser: Browser, user: (typeof USERS)[keyof typeof USERS], rows: GardenRow[]) {
  const context = await browser.newContext();
  await installSupabaseMock(context, user, rows);
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Growing ideas" })).toBeVisible();
  return { context, page };
}

async function plantIdea(page: Page, title: string, description: string) {
  await page.getByLabel("Idea title").fill(title);
  await page.getByLabel(/A little more about it/).fill(description);
  await page.getByRole("button", { name: /Plant this idea/ }).click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
}

test.skip(Boolean(process.env.E2E_BASE_URL), "This mocked-backend isolation test runs only against the local standalone application.");

test("two independent browser sessions can create and read only their own ideas", async ({ browser }) => {
  const rows: GardenRow[] = [];
  const gardenA = await openGarden(browser, USERS.a, rows);
  const gardenB = await openGarden(browser, USERS.b, rows);

  try {
    await plantIdea(gardenA.page, "Browser A test idea", "Invented test content for session A.");
    await plantIdea(gardenB.page, "Browser B test idea", "Invented test content for session B.");

    await expect(gardenA.page.getByRole("heading", { name: "Browser B test idea" })).toHaveCount(0);
    await expect(gardenB.page.getByRole("heading", { name: "Browser A test idea" })).toHaveCount(0);

    await gardenA.page.reload();
    await gardenB.page.reload();

    await expect(gardenA.page.getByRole("heading", { name: "Browser A test idea" })).toBeVisible();
    await expect(gardenA.page.getByRole("heading", { name: "Browser B test idea" })).toHaveCount(0);
    await expect(gardenB.page.getByRole("heading", { name: "Browser B test idea" })).toBeVisible();
    await expect(gardenB.page.getByRole("heading", { name: "Browser A test idea" })).toHaveCount(0);

    expect(rows).toHaveLength(2);
    expect(new Set(rows.map(row => row.owner_id))).toEqual(new Set([USERS.a.id, USERS.b.id]));
  } finally {
    await gardenA.context.close();
    await gardenB.context.close();
  }
});
