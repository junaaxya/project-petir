"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Badge } from "@/components/common/Badge";
import { Icon, type IconName } from "@/components/common/Icon";
import { QueryErrorState } from "@/components/common/QueryState";
import { useHealth } from "@/hooks/useHealth";
import { usePowerLatest } from "@/hooks/usePowerLatest";
import { usePowerSummary } from "@/hooks/usePowerHistory";
import { useQualityEvents } from "@/hooks/useQualityEvents";
import { formatRelativeFromIso } from "@/lib/realtime";
import { DEFAULT_NODE_ID } from "@/lib/station";
import { nodeStatusLabel, streamNameLabel, streamStatusLabel } from "@/lib/uiLabels";

const POWER_LABEL: Record<string, { label: string; cls: string }> = {
  available: { label: "Tersedia", cls: "bg-emerald-400/15 text-emerald-300" },
  stale: { label: "Tidak terkini", cls: "bg-amber-400/15 text-amber-300" },
  not_ready: { label: "Sensor belum siap", cls: "bg-slate-400/15 text-slate-300" },
  overflow: { label: "Melebihi rentang", cls: "bg-red-500/15 text-red-300" },
  unavailable: { label: "Belum tersedia", cls: "bg-slate-400/15 text-slate-300" },
};

function fmt(value: number | null | undefined, digits: number, unit: string) {
  return value == null ? "—" : `${value.toLocaleString("id-ID", { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${unit}`;
}

function useLast24h() {
  const [range] = useState(() => {
    const to = new Date();
    return { from: new Date(to.getTime() - 86_400_000).toISOString(), to: to.toISOString() };
  });
  return range;
}

function SummaryCard({ title, icon, href, badge, period = "24 jam terakhir", children }: { title: string; icon: IconName; href: string; badge?: ReactNode; period?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)]/80 p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-sea/10 text-sea"><Icon name={icon} /></span>
          <div>
            <h2 className="font-bold text-[var(--color-text)]">{title}</h2>
            <p className="text-xs text-[var(--color-text-muted)]">{period}</p>
          </div>
        </div>
        {badge}
      </div>
      <div className="flex-1">{children}</div>
      <Link href={href} className="mt-5 inline-flex items-center gap-1 self-start text-sm font-medium text-sea hover:underline">
        Lihat detail <Icon name="arrow" className="h-4 w-4" />
      </Link>
    </section>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl bg-[var(--color-bg)]/60 px-3 py-2.5">
      <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--color-text-muted)]">{label}</p>
      <p className="mt-1 whitespace-nowrap font-mono text-base font-semibold tabular-nums text-[var(--color-text)] sm:text-lg">{value}</p>
      {sub ? <p className="text-[11px] text-[var(--color-text-muted)]">{sub}</p> : null}
    </div>
  );
}

const skeleton = <div className="h-32 animate-pulse rounded-xl bg-[var(--color-border)]" />;

export function PowerSummaryCard() {
  const range = useLast24h();
  const latest = usePowerLatest(DEFAULT_NODE_ID);
  const summary = usePowerSummary({ ...range, node: DEFAULT_NODE_ID });
  const sample = latest.data?.sample;
  const status = POWER_LABEL[latest.data?.availability ?? "unavailable"];
  const realtime = latest.data?.availability === "available";

  return (
    <SummaryCard title="Daya" icon="power" href="/admin/power" period="Saat ini · rekap 24 jam" badge={latest.data ? <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${status.cls}`}>{status.label}</span> : null}>
      {latest.isError ? (
        <QueryErrorState error={latest.error} onRetry={() => latest.refetch()} label="Daya" />
      ) : latest.isLoading ? skeleton : (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Tegangan" value={realtime ? fmt(sample?.bus_voltage_v, 2, "V") : "—"} />
            <Stat label="Arus" value={realtime ? fmt(sample?.current_a, 2, "A") : "—"} />
            <Stat label="Daya" value={realtime ? fmt(sample?.power_w, 1, "W") : "—"} />
          </div>
          {summary.data ? (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-[var(--color-text-muted)]">Daya rata-rata</dt><dd className="text-right font-medium tabular-nums text-[var(--color-text)]">{fmt(summary.data.metrics.power_w?.avg, 2, "W")}</dd>
              <dt className="text-[var(--color-text-muted)]">Daya maks</dt><dd className="text-right font-medium tabular-nums text-[var(--color-text)]">{fmt(summary.data.metrics.power_w?.max, 2, "W")}</dd>
              <dt className="text-[var(--color-text-muted)]">Energi terpakai</dt><dd className="text-right font-medium tabular-nums text-[var(--color-text)]">{fmt(summary.data.energy_wh.consumed, 1, "Wh")}</dd>
            </dl>
          ) : summary.isLoading ? <div className="h-16 animate-pulse rounded-xl bg-[var(--color-border)]" /> : null}
          <p className="text-xs text-[var(--color-text-muted)]">
            {latest.data?.freshness.last_update_utc ? `Pembaruan ${formatRelativeFromIso(latest.data.freshness.last_update_utc)}` : "Belum ada pembaruan"}
            {!realtime && latest.data ? " · nilai realtime disembunyikan karena data tidak terkini" : ""}
          </p>
        </div>
      )}
    </SummaryCard>
  );
}

const STREAM_DOT: Record<string, string> = {
  fresh: "bg-emerald-400",
  stale: "bg-amber-400",
  offline: "bg-red-400",
  idle: "bg-slate-400",
  unknown: "bg-slate-500",
  no_data: "bg-slate-500",
};

export function HealthSummaryCard() {
  const health = useHealth(DEFAULT_NODE_ID);
  const data = health.data;
  const availability = data?.data_availability === "available" ? "Tersedia" : data?.data_availability === "degraded" ? "Terbatas" : "Tidak tersedia";

  return (
    <SummaryCard title="Kesehatan" icon="heart" href="/admin/health" period="Status saat ini" badge={data ? <Badge variant={data.station_status ?? "no_data"} label={nodeStatusLabel(data.station_status)} /> : null}>
      {health.isError ? (
        <QueryErrorState error={health.error} onRetry={() => health.refetch()} label="Kesehatan" />
      ) : health.isLoading ? skeleton : (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between rounded-xl bg-[var(--color-bg)]/60 px-3 py-2.5 text-sm">
            <span className="text-[var(--color-text-muted)]">Ketersediaan data</span>
            <span className="font-semibold text-[var(--color-text)]">{availability}</span>
          </div>
          {data?.freshness?.length ? (
            <ul className="flex flex-col divide-y divide-white/5 rounded-xl bg-[var(--color-bg)]/60">
              {data.freshness.map((s) => (
                <li key={s.stream} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                  <span className="flex items-center gap-2 text-[var(--color-text)]"><span className={`h-2 w-2 rounded-full ${STREAM_DOT[s.status] ?? "bg-slate-500"}`} />{streamNameLabel(s.stream)}</span>
                  <span className="text-right text-xs text-[var(--color-text-muted)]">{streamStatusLabel(s.status)}{s.updated_at_utc ? ` · ${formatRelativeFromIso(s.updated_at_utc)}` : ""}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-[var(--color-text-muted)]">Tidak ada data stream.</p>
          )}
        </div>
      )}
    </SummaryCard>
  );
}

export function QualitySummaryCard() {
  const range = useLast24h();
  const query = useQualityEvents({ ...range, node: DEFAULT_NODE_ID, page: 1, page_size: 1 });
  const summary = query.data?.summary;
  const counts = summary?.effective_counts ?? summary?.counts;
  const total = counts ? counts.ok + counts.warn + counts.invalid : 0;
  const pct = (n: number) => (total > 0 ? (n / total) * 100 : 0);
  const okPct = counts ? pct(counts.ok) : 0;

  return (
    <SummaryCard title="Kualitas Data" icon="check" href="/admin/quality" badge={total > 0 ? <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${okPct >= 95 ? "bg-emerald-400/15 text-emerald-300" : okPct >= 80 ? "bg-amber-400/15 text-amber-300" : "bg-red-500/15 text-red-300"}`}>{okPct.toLocaleString("id-ID", { maximumFractionDigits: 1 })}% baik</span> : null}>
      {query.isError ? (
        <QueryErrorState error={query.error} onRetry={() => query.refetch()} label="Kualitas data" />
      ) : query.isLoading ? skeleton : !counts || total === 0 ? (
        <p className="text-sm text-[var(--color-text-muted)]">Belum ada menit data cuaca pada 24 jam terakhir.</p>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex h-3 overflow-hidden rounded-full bg-white/10" role="img" aria-label={`Baik ${counts.ok}, peringatan ${counts.warn}, tidak valid ${counts.invalid} menit`}>
            <div className="bg-emerald-400" style={{ width: `${pct(counts.ok)}%` }} />
            <div className="bg-amber-400" style={{ width: `${pct(counts.warn)}%` }} />
            <div className="bg-red-500" style={{ width: `${pct(counts.invalid)}%` }} />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Baik" value={counts.ok.toLocaleString("id-ID")} sub="menit" />
            <Stat label="Peringatan" value={counts.warn.toLocaleString("id-ID")} sub="menit" />
            <Stat label="Tidak valid" value={counts.invalid.toLocaleString("id-ID")} sub="menit" />
          </div>
          <p className="text-xs text-[var(--color-text-muted)]">Dari {summary?.total_minutes.toLocaleString("id-ID")} menit data cuaca.</p>
        </div>
      )}
    </SummaryCard>
  );
}
