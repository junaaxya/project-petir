import { expect, test, type Page, type Route } from "@playwright/test";

const HISTORY = {
  node_id: "petir2-nelayan-01",
  interval: "5m",
  from_utc: "2026-11-27T17:00:00Z",
  to_utc: "2026-11-28T17:00:00Z",
  series: [{
    bucket: "2026-11-28T09:00:00Z",
    minute_count: 1,
    sample_count: 6,
    ready_count: 6,
    overflow_count: 0,
    invalid_count: 0,
    bus_voltage_avg_v: 5,
    bus_voltage_min_v: 5,
    bus_voltage_max_v: 5,
    shunt_voltage_avg_mv: 0,
    shunt_voltage_min_mv: 0,
    shunt_voltage_max_mv: 0,
    current_avg_a: 0,
    current_min_a: 0,
    current_max_a: 0,
    power_avg_w: 0,
    power_min_w: 0,
    power_max_w: 0,
    energy_wh_last: 0,
    conversion_ready: true,
    overflow: false,
    sensor_health: "ok",
    calibration_status: "nominal_unvalidated",
    availability: "available",
    last_sample_ts_utc: "2026-11-28T09:00:00Z",
    updated_at_utc: "2026-11-28T09:00:00Z",
  }],
  meta: { count: 1, downsampled: true },
};

const SUMMARY = {
  node_id: "petir2-nelayan-01",
  from_utc: "2026-11-27T17:00:00Z",
  to_utc: "2026-11-28T17:00:00Z",
  valid_minutes: 1,
  total_minutes: 1,
  metrics: {
    bus_voltage_v: { min: 5, avg: 5, max: 5 },
    shunt_voltage_mv: { min: 0, avg: 0, max: 0 },
    current_a: { min: 0, avg: 0, max: 0 },
    power_w: { min: 0, avg: 0, max: 0 },
  },
  energy_wh: { first: 0, last: 0, consumed: 0 },
};

async function routePower(page: Page, latest: Record<string, unknown>, history = HISTORY) {
  await page.route("**/api/**", async (route: Route) => {
    const pathname = new URL(route.request().url()).pathname;
    const body = pathname === "/api/power/latest" ? latest
      : pathname === "/api/power/history" ? history
      : pathname === "/api/power/summary" ? SUMMARY
      : pathname === "/api/system/nodes" ? { items: [] }
      : { items: [] };
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
}

test.describe("Phase 8G power semantics", () => {
  test("keeps valid zero distinct from unavailable and labels nominal calibration honestly", async ({ page }) => {
    await routePower(page, {
      node_id: "petir2-nelayan-01",
      availability: "available",
      freshness: { last_update_utc: "2026-11-28T09:00:00Z", age_seconds: 2, stale_after_seconds: 120 },
      sample: {
        timestamp_utc: "2026-11-28T09:00:00Z",
        bus_voltage_v: 5,
        shunt_voltage_mv: 0,
        current_a: 0,
        power_w: 0,
        energy_wh: 0,
        conversion_ready: true,
        overflow: false,
        sensor_health: "ok",
        calibration_status: "nominal_unvalidated",
      },
    });
    await page.goto("/power");
    const latest = page.getByTestId("power-latest-grid");
    await expect(page.getByRole("heading", { name: "Pemantauan Daya" })).toBeVisible();
    await expect(latest.getByText("0,000 A", { exact: true })).toBeVisible();
    await expect(latest.getByText("0,00 W", { exact: true })).toBeVisible();
    await expect(page.getByText("Kalibrasi nominal", { exact: true })).toBeVisible();
    await expect(page.getByText("Belum divalidasi dengan multimeter.")).toBeVisible();
    await expect(page.getByText(/belum mewakili seluruh konsumsi Raspberry Pi/i)).toBeVisible();
    await expect(page.getByText(/persentase baterai|estimasi runtime/i)).toHaveCount(0);
  });

  test("does not turn not-ready measurements into numeric zero", async ({ page }) => {
    await routePower(page, {
      node_id: "petir2-nelayan-01",
      availability: "not_ready",
      freshness: { last_update_utc: "2026-11-28T09:00:00Z", age_seconds: 1, stale_after_seconds: 120 },
      sample: {
        timestamp_utc: "2026-11-28T09:00:00Z",
        bus_voltage_v: null,
        shunt_voltage_mv: null,
        current_a: null,
        power_w: null,
        energy_wh: null,
        conversion_ready: false,
        overflow: false,
        sensor_health: "not_ready",
        calibration_status: "nominal_unvalidated",
      },
    }, { ...HISTORY, series: [] });
    await page.goto("/power");
    const latest = page.getByTestId("power-latest-grid");
    await expect(page.getByText("Sensor belum siap", { exact: true })).toBeVisible();
    await expect(latest.getByText("—", { exact: true })).toHaveCount(4);
    await expect(latest.getByText("0,000 A", { exact: true })).toHaveCount(0);
  });

  test("shows unavailable without fabricating zero or nominal calibration", async ({ page }) => {
    await routePower(page, {
      node_id: "petir2-nelayan-01",
      availability: "unavailable",
      freshness: { last_update_utc: null, age_seconds: null, stale_after_seconds: 120 },
      sample: null,
    }, { ...HISTORY, series: [] });
    await page.goto("/power");
    await expect(page.getByText("Belum tersedia", { exact: true })).toBeVisible();
    await expect(page.getByText("Status kalibrasi belum diketahui", { exact: true })).toBeVisible();
    await expect(page.getByTestId("power-latest-grid").getByText("—", { exact: true })).toHaveCount(4);
  });

  test("shows overflow and invalid calibration distinctly", async ({ page }) => {
    await routePower(page, {
      node_id: "petir2-nelayan-01",
      availability: "overflow",
      freshness: { last_update_utc: "2026-11-28T09:00:00Z", age_seconds: 1, stale_after_seconds: 120 },
      sample: {
        timestamp_utc: "2026-11-28T09:00:00Z",
        bus_voltage_v: null, shunt_voltage_mv: null, current_a: null, power_w: null, energy_wh: null,
        conversion_ready: false, overflow: true, sensor_health: "overflow", calibration_status: "invalid",
      },
    }, { ...HISTORY, series: [] });
    await page.goto("/power");
    await expect(page.getByText("Melebihi rentang sensor", { exact: true })).toBeVisible();
    await expect(page.getByText("Kalibrasi tidak valid", { exact: true })).toBeVisible();
    await expect(page.getByText("Nilai pengukuran tidak boleh dianggap valid.")).toBeVisible();
  });

  test("marks stale data as last-known rather than realtime", async ({ page }) => {
    await routePower(page, {
      node_id: "petir2-nelayan-01",
      availability: "stale",
      freshness: { last_update_utc: "2026-11-28T09:00:00Z", age_seconds: 900, stale_after_seconds: 120 },
      sample: {
        timestamp_utc: "2026-11-28T09:00:00Z",
        bus_voltage_v: 5,
        shunt_voltage_mv: 1,
        current_a: 0.2,
        power_w: 1,
        energy_wh: 2,
        conversion_ready: true,
        overflow: false,
        sensor_health: "ok",
        calibration_status: "nominal_unvalidated",
      },
    });
    await page.goto("/power");
    await expect(page.getByText("Tidak terkini", { exact: true })).toBeVisible();
    await expect(page.getByText(/data terakhir dan tidak boleh dianggap realtime/i)).toBeVisible();
  });
});
