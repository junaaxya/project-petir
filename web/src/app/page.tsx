"use client";

import { useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/common/Icon";
import { StationHero } from "@/components/overview/StationHero";
import { StationShowcase } from "@/components/overview/StationShowcase";
import { useSiteConfig } from "@/components/common/SiteConfigProvider";
import { useWeatherLatest } from "@/hooks/useLatest";
import { useHealth } from "@/hooks/useHealth";
import { useLightningLatest } from "@/hooks/useLightningLatest";
import { DailyForecastSection } from "@/components/overview/DailyForecastSection";
import { OverviewGrid } from "@/components/overview/OverviewGrid";
import { LightningOverviewSection } from "@/components/overview/LightningOverviewSection";
import { NodeSelect } from "@/components/common/NodeSelect";
import { formatRelativeFromIso } from "@/lib/realtime";
import type { NodeStatus } from "@/lib/types";
import { EmptyState } from "@/components/common/EmptyState";
import { QueryErrorState } from "@/components/common/QueryState";
import { DEFAULT_NODE_ID } from "@/lib/station";

function formatWeatherLatestTs(val?: string | null): string {
  if (!val) return "—";
  return new Date(val).toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }) + " WIB";
}

function getWeatherFreshness(nodeStatus: NodeStatus | null | undefined, isoTs?: string | null) {
  if (nodeStatus === "offline") {
    return {
      label: "Offline",
      detail: isoTs ? `Data terakhir ${formatRelativeFromIso(isoTs)}` : "Data realtime belum tersedia",
      className: "border-red-500/30 bg-red-500/10 text-red-300",
      dotClassName: "bg-red-400",
    };
  }

  if (!isoTs) {
    return {
      label: "Belum ada data",
      detail: "Menunggu data sensor terbaru",
      className: "border-slate-500/30 bg-slate-500/10 text-slate-300",
      dotClassName: "bg-slate-400",
    };
  }

  const ageSec = Math.max(0, Math.floor((Date.now() - new Date(isoTs).getTime()) / 1000));

  if (ageSec <= 20) {
    return {
      label: "Aktif",
      detail: `Data masuk ${formatRelativeFromIso(isoTs)}`,
      className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
      dotClassName: "bg-emerald-400",
    };
  }

  if (ageSec <= 60) {
    return {
      label: "Mulai telat",
      detail: `Data terakhir ${formatRelativeFromIso(isoTs)}`,
      className: "border-amber-500/30 bg-amber-500/10 text-amber-300",
      dotClassName: "bg-amber-400",
    };
  }

  return {
    label: "Terlambat",
    detail: `Data terakhir ${formatRelativeFromIso(isoTs)}`,
    className: "border-orange-500/30 bg-orange-500/10 text-orange-300",
    dotClassName: "bg-orange-400",
  };
}

export default function OverviewPage() {
  const site = useSiteConfig();
  const [node, setNode] = useState<string>(DEFAULT_NODE_ID);

  const nodeParam = node || undefined;

  const weatherQuery = useWeatherLatest(nodeParam);
  const healthQuery = useHealth(nodeParam);
  const lightningQuery = useLightningLatest(nodeParam);
  const latest = weatherQuery.data;
  const health = healthQuery.data;
  const lightning = lightningQuery.data;
  const weatherFreshness = getWeatherFreshness(health?.station_status, latest?.minute?.minute_utc);

  return (
    <div className="flex flex-col gap-8 sm:gap-10">
      <StationHero
        siteName={site.siteName}
        nodeStatus={health?.station_status}
        lightningStatus={lightning?.minute?.status}
        updatedAt={health?.updated_at_utc}
        loading={healthQuery.isLoading || lightningQuery.isLoading}
      />

      <DailyForecastSection node={nodeParam} actions={<NodeSelect value={node} onChange={setNode} />} />

      <div className="grid gap-8 lg:grid-cols-2 lg:gap-6">
        {lightningQuery.isError ? (
          <QueryErrorState error={lightningQuery.error} onRetry={() => lightningQuery.refetch()} label="Status petir" />
        ) : (
          <LightningOverviewSection
            lightning={lightning}
            lightningLoading={lightningQuery.isLoading}
            nodeStatus={health?.station_status}
          />
        )}

        <section className="flex flex-col gap-4">
          <div className="flex items-end justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sea/15 text-[var(--color-sea)]"><Icon name="cloud" /></span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold tracking-tight text-[var(--color-text)]">Cuaca Saat Ini</h2>
                  <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${weatherFreshness.className}`}>
                    <span className={`inline-flex h-2 w-2 rounded-full ${weatherFreshness.dotClassName}`} aria-hidden="true" />
                    {weatherFreshness.label}
                  </span>
                </div>
                <p className="text-sm text-[var(--color-text-muted)]">
                  {latest?.minute ? `Diperbarui ${formatWeatherLatestTs(latest.minute.minute_utc)}` : "Data sensor cuaca terbaru"}
                </p>
              </div>
            </div>
            <Link href="/weather" className="shrink-0 text-sm font-medium text-[var(--color-sea)] hover:underline">Detail →</Link>
          </div>
          {weatherQuery.isError ? (
            <QueryErrorState error={weatherQuery.error} onRetry={() => weatherQuery.refetch()} label="Cuaca saat ini" />
          ) : !weatherQuery.isLoading && !latest?.minute ? (
            <EmptyState
              message="Data cuaca belum tersedia"
              detail="Status aman tidak ditampilkan sampai data sensor yang valid tersedia."
            />
          ) : (
            <OverviewGrid minute={latest?.minute} loading={weatherQuery.isLoading} nodeStatus={health?.station_status} />
          )}
        </section>
      </div>

      <StationShowcase />

    </div>
  );
}
