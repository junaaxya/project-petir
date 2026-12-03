"use client";

import { Suspense, useCallback, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Card } from "@/components/common/Card";
import { HistoryFilterBar } from "@/components/common/HistoryFilterBar";
import { NodeSelect } from "@/components/common/NodeSelect";
import { DEFAULT_NODE_ID } from "@/lib/station";
import { QueryErrorState } from "@/components/common/QueryState";
import { PowerMetricChart } from "@/components/power/PowerMetricChart";
import { usePowerLatest } from "@/hooks/usePowerLatest";
import { usePowerHistory, usePowerSummary } from "@/hooks/usePowerHistory";
import { getPowerExportUrl, type PowerHistoryParams } from "@/lib/api";
import { dateRangeToApiRange, normalizeDateRange, parseHistoryRangePreset, presetToDateRange, type HistoryRangePreset } from "@/lib/historyFilters";
import type { PowerAvailability, PowerMetricSummary } from "@contracts";

type Interval = PowerHistoryParams["interval"];

const STATUS: Record<PowerAvailability, { label: string; className: string }> = {
  available: { label: "Tersedia", className: "border-green-800 bg-green-900/40 text-green-400" },
  stale: { label: "Tidak terkini", className: "border-amber-800 bg-amber-900/40 text-amber-400" },
  not_ready: { label: "Sensor belum siap", className: "border-slate-700 bg-slate-900/50 text-slate-300" },
  overflow: { label: "Melebihi rentang sensor", className: "border-red-800 bg-red-900/40 text-red-400" },
  unavailable: { label: "Belum tersedia", className: "border-gray-700 bg-gray-800/60 text-gray-400" },
};

function number(value: number | null | undefined, digits: number, unit: string) {
  return value == null ? "—" : `${value.toLocaleString("id-ID", { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${unit}`;
}

function timestamp(value: string | null | undefined) {
  if (!value) return "—";
  return new Date(value).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "medium" });
}

function calibrationCopy(status: string | null | undefined) {
  if (status === "multimeter_validated") return { title: "Kalibrasi tervalidasi", detail: "Validasi multimeter tercatat." };
  if (status === "nominal_unvalidated") return { title: "Kalibrasi nominal", detail: "Belum divalidasi dengan multimeter." };
  if (status === "invalid") return { title: "Kalibrasi tidak valid", detail: "Nilai pengukuran tidak boleh dianggap valid." };
  return { title: "Status kalibrasi belum diketahui", detail: "Belum ada status kalibrasi yang dapat diverifikasi." };
}

function MetricCard({ label, value, note }: { label: string; value: string; note?: string }) {
  return <Card><p className="text-xs font-medium uppercase tracking-wider text-[var(--color-text-muted)]">{label}</p><p className="mt-2 text-xl font-semibold tabular-nums text-[var(--color-text)] sm:text-2xl">{value}</p>{note ? <p className="mt-1 text-xs text-[var(--color-text-muted)]">{note}</p> : null}</Card>;
}

function Stats({ label, stats, unit, digits }: { label: string; stats?: PowerMetricSummary; unit: string; digits: number }) {
  return <Card><p className="text-sm font-semibold text-[var(--color-text)]">{label}</p><dl className="mt-3 grid grid-cols-3 gap-2 text-xs"><div><dt className="text-[var(--color-text-muted)]">Minimum</dt><dd className="mt-1 font-medium tabular-nums">{number(stats?.min, digits, unit)}</dd></div><div><dt className="text-[var(--color-text-muted)]">Rata-rata</dt><dd className="mt-1 font-medium tabular-nums">{number(stats?.avg, digits, unit)}</dd></div><div><dt className="text-[var(--color-text-muted)]">Maksimum</dt><dd className="mt-1 font-medium tabular-nums">{number(stats?.max, digits, unit)}</dd></div></dl></Card>;
}

function PowerPageContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const node = searchParams.get("node") || DEFAULT_NODE_ID;
  const preset = parseHistoryRangePreset(searchParams.get("range"));
  const intervalParam = searchParams.get("interval");
  const interval: Interval = intervalParam === "1m" || intervalParam === "5m" || intervalParam === "15m" || intervalParam === "1h" ? intervalParam : "5m";
  const { fromDate, toDate } = useMemo(() => preset === "custom" ? normalizeDateRange(searchParams.get("from_date") ?? "", searchParams.get("to_date") ?? "") : presetToDateRange(preset), [preset, searchParams]);
  const { from, to } = useMemo(() => dateRangeToApiRange(fromDate, toDate), [fromDate, toDate]);
  const nodeParam = node || undefined;
  const setQuery = useCallback((updates: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams.toString());
    Object.entries(updates).forEach(([key, value]) => value ? next.set(key, value) : next.delete(key));
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [pathname, router, searchParams]);
  const onPreset = (value: HistoryRangePreset) => value === "custom" ? setQuery({ range: value, from_date: fromDate, to_date: toDate }) : setQuery({ range: value, from_date: null, to_date: null });
  const historyParams = useMemo(() => ({ from, to, interval, node: nodeParam }), [from, to, interval, nodeParam]);
  const summaryParams = useMemo(() => ({ from, to, node: nodeParam }), [from, to, nodeParam]);
  const latest = usePowerLatest(nodeParam);
  const history = usePowerHistory(historyParams);
  const summary = usePowerSummary(summaryParams);
  const state = latest.data?.availability;
  const status = state ? STATUS[state] : null;
  const reading = latest.data?.sample;
  const points = history.data?.series ?? [];
  const calibration = calibrationCopy(reading?.calibration_status);

  return <div className="flex flex-col gap-5">
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><div><h1 className="text-lg font-semibold text-[var(--color-text)]">Pemantauan Daya</h1><p className="mt-1 text-sm text-[var(--color-text-muted)]">Telemetry SEN0291 untuk tegangan, arus, daya, dan energi.</p></div><NodeSelect value={node} onChange={(value) => setQuery({ node: value || null })} /></div>

    {latest.isError ? <QueryErrorState error={latest.error} onRetry={() => latest.refetch()} label="Status daya" /> : latest.isLoading ? <Card><p className="text-sm text-[var(--color-text-muted)]">Memuat status sensor…</p></Card> : <Card>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div><div className="flex items-center gap-2"><h2 className="font-semibold text-[var(--color-text)]">Status Sensor</h2>{status ? <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${status.className}`}>{status.label}</span> : null}</div><p className="mt-2 text-sm text-[var(--color-text-muted)]">Pembaruan terakhir: {timestamp(latest.data?.freshness.last_update_utc)}</p>{state === "stale" ? <p className="mt-1 text-xs text-amber-400">Nilai di bawah adalah data terakhir dan tidak boleh dianggap realtime.</p> : null}</div><div className="rounded-lg border border-amber-800/60 bg-amber-950/30 p-3 text-xs text-amber-200"><p className="font-semibold">{calibration.title}</p><p className="mt-1">{calibration.detail}</p></div></div>
      <p className="mt-3 border-t border-[var(--color-border)] pt-3 text-xs text-[var(--color-text-muted)]">Konfigurasi sementara masih menggunakan adaptor AC; pembacaan ini belum mewakili seluruh konsumsi Raspberry Pi.</p>
    </Card>}

    <section data-testid="power-latest-grid" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <MetricCard label="Tegangan Bus" value={number(reading?.bus_voltage_v, 2, "V")} />
      <MetricCard label="Arus" value={number(reading?.current_a, 3, "A")} />
      <MetricCard label="Daya" value={number(reading?.power_w, 2, "W")} />
      <MetricCard label="Energi" value={number(reading?.energy_wh, 2, "Wh")} note="Akumulasi telemetry, bukan kapasitas baterai" />
    </section>

    <div className="flex flex-col gap-3">
      <HistoryFilterBar preset={preset} fromDate={fromDate} toDate={toDate} onPresetChange={onPreset} onFromDateChange={(value) => setQuery({ range: "custom", from_date: value, to_date: toDate })} onToDateChange={(value) => setQuery({ range: "custom", from_date: fromDate, to_date: value })} />
      <div className="flex flex-wrap items-center gap-2"><label htmlFor="power-interval" className="text-xs text-[var(--color-text-muted)]">Interval</label><select id="power-interval" value={interval} onChange={(event) => setQuery({ interval: event.target.value })} className="rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm"><option value="1m">1 menit</option><option value="5m">5 menit</option><option value="15m">15 menit</option><option value="1h">1 jam</option></select><a href={getPowerExportUrl(historyParams)} className="ml-auto rounded-md border border-[var(--color-border)] px-3 py-2 text-sm font-medium hover:bg-[var(--color-surface)]">Ekspor CSV</a></div>
    </div>

    {(history.isError || summary.isError) ? <QueryErrorState error={history.error ?? summary.error} onRetry={() => { void history.refetch(); void summary.refetch(); }} label="Riwayat daya" /> : null}

    <section><h2 className="mb-3 text-base font-semibold text-[var(--color-text)]">Ringkasan Rentang</h2>{summary.isLoading ? <Card><p className="text-sm text-[var(--color-text-muted)]">Memuat ringkasan…</p></Card> : <><div className="grid gap-3 md:grid-cols-3"><Stats label="Tegangan" stats={summary.data?.metrics.bus_voltage_v} unit="V" digits={2} /><Stats label="Arus" stats={summary.data?.metrics.current_a} unit="A" digits={3} /><Stats label="Daya" stats={summary.data?.metrics.power_w} unit="W" digits={2} /></div><Card className="mt-3"><p className="text-sm font-semibold">Konsumsi Energi</p><p className="mt-2 text-xl font-semibold tabular-nums">{number(summary.data?.energy_wh.consumed, 2, "Wh")}</p><p className="mt-1 text-xs text-[var(--color-text-muted)]">Selisih counter energi dalam rentang terpilih · {summary.data?.valid_minutes ?? 0} menit valid</p></Card></>}</section>

    <section><h2 className="mb-3 text-base font-semibold text-[var(--color-text)]">Grafik Historis</h2><div className="grid gap-4 lg:grid-cols-2"><PowerMetricChart title="Tegangan" unit="V" color="#38bdf8" points={points} value={(p) => p.bus_voltage_avg_v} loading={history.isLoading} /><PowerMetricChart title="Arus" unit="A" color="#a78bfa" points={points} value={(p) => p.current_avg_a} loading={history.isLoading} /><PowerMetricChart title="Daya" unit="W" color="#f59e0b" points={points} value={(p) => p.power_avg_w} loading={history.isLoading} /><PowerMetricChart title="Energi" unit="Wh" color="#22c55e" points={points} value={(p) => p.energy_wh_last} loading={history.isLoading} /></div></section>

    <section><h2 className="mb-3 text-base font-semibold text-[var(--color-text)]">Data Sensor</h2><Card className="overflow-x-auto p-0"><table className="min-w-full text-left text-xs"><caption className="sr-only">Riwayat pengukuran daya SEN0291 dalam waktu WIB</caption><thead className="border-b border-[var(--color-border)] text-[var(--color-text-muted)]"><tr><th scope="col" className="p-3">Waktu WIB</th><th scope="col" className="p-3">V</th><th scope="col" className="p-3">A</th><th scope="col" className="p-3">W</th><th scope="col" className="p-3">Wh</th><th scope="col" className="p-3">Status</th></tr></thead><tbody>{points.map((point) => <tr key={point.bucket} className="border-b border-[var(--color-border)] last:border-0"><td className="p-3 whitespace-nowrap">{timestamp(point.bucket)}</td><td className="p-3 tabular-nums">{number(point.bus_voltage_avg_v, 2, "")}</td><td className="p-3 tabular-nums">{number(point.current_avg_a, 3, "")}</td><td className="p-3 tabular-nums">{number(point.power_avg_w, 2, "")}</td><td className="p-3 tabular-nums">{number(point.energy_wh_last, 2, "")}</td><td className="p-3">{point.availability}</td></tr>)}{!history.isLoading && points.length === 0 ? <tr><td colSpan={6} className="p-6 text-center text-[var(--color-text-muted)]">Belum ada data daya pada rentang ini.</td></tr> : null}</tbody></table></Card></section>
  </div>;
}

export default function PowerPage() {
  return <Suspense fallback={<div className="h-24 animate-pulse rounded bg-[var(--color-border)]" />}><PowerPageContent /></Suspense>;
}
