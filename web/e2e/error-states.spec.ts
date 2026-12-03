import { expect, test, type Page, type Route } from "@playwright/test";

const EMPTY_META = { page: 1, page_size: 20, total_items: 0, total_pages: 0 };

async function failAllApi(page: Page, status: 401 | 403 | 503) {
  await page.route("**/api/**", async (route) => {
    await route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify({ error: { code: `TEST_${status}`, message: `test ${status}` } }),
    });
  });
}

function emptyWanStatus() {
  const check = { iface: null, connection: null, ipv4: null, gateway: null, ok: null, detail: null, route_metric: null };
  return {
    available: false,
    ts_utc: null,
    mode: null,
    active_uplink_iface: null,
    active_uplink_kind: null,
    primary_badge: "unknown",
    message: "Diagnostik belum tersedia",
    decision: {
      eth_fail_count: null,
      eth_recover_count: null,
      fail_threshold: null,
      recover_threshold: null,
      last_change: null,
      last_event: null,
    },
    checks: { eth: check, wifi: check },
    default_routes: [],
    frontend_summary: { badge: "unknown", message: "Diagnostik belum tersedia", recommended_color: null },
    recent_events: [],
  };
}

async function fulfillEmptyApi(route: Route) {
  const url = new URL(route.request().url());
  let body: unknown;
  if (url.pathname === "/api/health/latest") {
    body = {
      station_status: "no_data",
      data_availability: "unavailable",
      updated_at_utc: null,
      freshness: [],
      disruption: { active: true, level: "unavailable" },
    };
  } else if (url.pathname === "/api/health/diagnostics") {
    body = { node_id: null, wan_failover: emptyWanStatus() };
  } else if (url.pathname === "/api/ingest/runs") {
    body = { node_id: null, items: [] };
  } else if (url.pathname === "/api/system/events") {
    body = { node_id: null, items: [], meta: EMPTY_META };
  } else if (url.pathname === "/api/system/nodes") {
    body = { items: [] };
  } else {
    body = { items: [], meta: EMPTY_META };
  }
  await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
}

test.describe("protected query states", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => window.sessionStorage.setItem("petir.admin.session", "1"));
  });

  for (const scenario of [
    { status: 401 as const, testId: "query-error-authentication", text: "Autentikasi diperlukan" },
    { status: 403 as const, testId: "query-error-forbidden", text: "Akses tidak diizinkan" },
    { status: 503 as const, testId: "query-error-unavailable", text: "Layanan belum tersedia" },
  ]) {
    test(`renders HTTP ${scenario.status} explicitly`, async ({ page }, testInfo) => {
      await failAllApi(page, scenario.status);
      await page.goto("/admin/health");
      await expect(page.getByTestId(scenario.testId).first()).toContainText(scenario.text);
      await expect(page.getByText("Tidak ada gangguan teknis terbaru")).toHaveCount(0);
      await expect(page.getByText("Belum ada aktivitas sistem")).toHaveCount(0);
      if (scenario.status === 503) {
        await page.screenshot({
          path: `artifacts/phase28-${testInfo.project.name}.png`,
          fullPage: true,
        });
      }
    });
  }

  test("renders network failure explicitly", async ({ page }) => {
    await page.route("**/api/**", (route) => route.abort("connectionrefused"));
    await page.goto("/admin/health");
    await expect(page.getByTestId("query-error-network").first()).toContainText("Gagal terhubung");
  });

  for (const surface of [
    { path: "/", name: "ringkasan" },
    { path: "/weather", name: "cuaca" },
    { path: "/lightning", name: "petir" },
    { path: "/admin/quality", name: "kualitas" },
  ]) {
    test(`keeps ${surface.name} HTTP 503 distinct from empty data`, async ({ page }) => {
      await failAllApi(page, 503);
      await page.goto(surface.path);
      await expect(page.getByTestId("query-error-unavailable").first()).toContainText("Layanan belum tersedia");
    });
  }

  test("redirects admin pages to login without a session and keeps operator endpoints dormant", async ({ page, context }) => {
    const protectedRequests: string[] = [];
    await page.route("**/api/**", async (route) => {
      const pathname = new URL(route.request().url()).pathname;
      if (
        pathname === "/api/health/diagnostics" ||
        pathname === "/api/ingest/runs" ||
        pathname.startsWith("/api/system/")
      ) {
        protectedRequests.push(pathname);
      }
      await fulfillEmptyApi(route);
    });
    await context.clearCookies();
    await page.addInitScript(() => window.sessionStorage.removeItem("petir.admin.session"));
    await page.goto("/admin/health");
    await expect(page).toHaveURL(/\/admin\/login/);
    await expect(page.getByRole("heading", { name: "Masuk Admin" })).toBeVisible();
    await expect.poll(() => protectedRequests.length).toBe(0);
  });

  test("renders disabled siren surface as unavailable instead of empty", async ({ page }) => {
    await failAllApi(page, 503);
    await page.goto("/admin/siren");
    await expect(page.getByTestId("query-error-unavailable").first()).toContainText("Layanan belum tersedia");
    await expect(page.getByText("Belum ada audit sirine")).toHaveCount(0);
  });

  test("integrates warning reads while keeping every physical command path locked", async ({ page }) => {
    const physicalWrites: string[] = [];
    await page.route("**/api/**", async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (request.method() !== "GET" && (path.includes("/warning/activations") || path.includes("/warning/commands") || path === "/api/siren/audit-test")) {
        physicalWrites.push(`${request.method()} ${path}`);
      }
      if (path === "/api/warning/devices") {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
          nodeId: "petir2-nelayan-01",
          relay: { health: "unknown", detail: null, updatedAt: null },
          fort: { health: "unknown", detail: null, updatedAt: null },
          speaker: { health: "unknown", detail: null, updatedAt: null },
          soundcard: { health: "unknown", detail: null, updatedAt: null },
          as3935: { health: "unknown", detail: null, updatedAt: null },
        }) });
      }
      if (path === "/api/warning/audio" || path === "/api/warning/presets") {
        return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
      }
      if (path === "/api/warning/auto-settings") {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ enabled: false, shadowMode: true, radiusKm: 20, cooldownMin: 10, volume: 80, presetId: null, validationStatus: "pending" }) });
      }
      if (path === "/api/warning/activations") {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: [], meta: { count: 0, page: 1, pageSize: 50, hasNext: false } }) });
      }
      await fulfillEmptyApi(route);
    });
    await page.goto("/admin/siren");
    await expect(page.getByRole("button", { name: "Aktivasi terkunci" })).toBeDisabled();
    await expect(page.getByText("Aktivasi fisik dinonaktifkan")).toBeVisible();
    await expect(page.getByText("Belum terverifikasi").first()).toBeVisible();
    await page.getByRole("tab", { name: "Riwayat" }).click();
    await expect(page.getByText("Belum ada aktivasi.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Kirim test sirine" })).toHaveCount(0);
    expect(physicalWrites).toHaveLength(0);
  });

  test("keeps genuine HTTP 200 empty data as empty-state", async ({ page }) => {
    await page.route("**/api/**", fulfillEmptyApi);
    await page.goto("/admin/health");
    await expect(page.getByText("Tidak ada data stream")).toBeVisible();
    await expect(page.getByText("Tidak ada gangguan teknis terbaru")).toBeVisible();
    await expect(page.getByText("Belum ada aktivitas sistem")).toBeVisible();
    await expect(page.locator("[data-testid^='query-error-']")).toHaveCount(0);
  });

  test("shows loading skeleton before a delayed response", async ({ page }) => {
    await page.route("**/api/**", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2_000));
      await fulfillEmptyApi(route);
    });
    await page.goto("/admin/health");
    await expect(page.locator(".animate-pulse").first()).toBeVisible();
  });

  test("marks backend-reported old sensor data as stale", async ({ page }) => {
    await page.route("**/api/**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname !== "/api/health/latest") {
        await fulfillEmptyApi(route);
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          station_status: "stale",
          data_availability: "degraded",
          updated_at_utc: "2026-11-24T20:00:00Z",
          freshness: [
            {
              stream: "weather",
              updated_at_utc: "2026-11-24T20:00:00Z",
              age_seconds: 3600,
              status: "stale",
            },
          ],
          disruption: { active: true, level: "warning" },
        }),
      });
    });
    await page.goto("/admin/health");
    await expect(page.getByTestId("stale-data-indicator")).toContainText("Data tidak terkini");
    await expect(page.getByTestId("fresh-data-indicator")).toHaveCount(0);
  });
});

test("mobile content can scroll clear of fixed navigation", async ({ page }, testInfo) => {
  await page.route("**/api/**", fulfillEmptyApi);
  await page.goto("/");
  if (!testInfo.project.name.startsWith("mobile")) {
    await expect(page.locator("nav.fixed.bottom-0")).toBeHidden();
    return;
  }
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const geometry = await page.evaluate(() => {
    const nav = document.querySelector("nav.fixed.bottom-0")?.getBoundingClientRect();
    const main = document.querySelector("main")?.getBoundingClientRect();
    return { navTop: nav?.top ?? 0, mainBottom: main?.bottom ?? 0 };
  });
  expect(geometry.mainBottom).toBeLessThanOrEqual(geometry.navTop);
});
