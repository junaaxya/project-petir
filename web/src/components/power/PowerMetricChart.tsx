"use client";

import dynamic from "next/dynamic";
import type { PowerHistoryPoint } from "@contracts";
import { Card } from "@/components/common/Card";
import { EmptyState } from "@/components/common/EmptyState";

const ReactECharts = dynamic(() => import("echarts-for-react"), { ssr: false });

export function PowerMetricChart({
  title,
  unit,
  color,
  points,
  value,
  loading,
}: {
  title: string;
  unit: string;
  color: string;
  points: PowerHistoryPoint[];
  value: (point: PowerHistoryPoint) => number | null;
  loading: boolean;
}) {
  if (loading) return <Card><div className="h-56 animate-pulse rounded bg-[var(--color-border)]" /></Card>;
  const values = points.map(value);
  if (!values.some((item) => item != null)) {
    return <Card><p className="mb-2 text-xs font-medium uppercase tracking-wider text-[var(--color-text-muted)]">{title}</p><EmptyState message="Belum ada data valid" detail="Nilai not ready, overflow, dan unavailable tidak ditampilkan sebagai nol." /></Card>;
  }
  const labels = points.map((point) => new Date(point.bucket).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }));
  const option = {
    aria: { enabled: true, description: `Grafik historis ${title} dalam ${unit}. Nilai tidak valid ditampilkan sebagai celah, bukan nol.` },
    animation: points.length < 500,
    grid: { top: 24, right: 8, bottom: 8, left: 8, containLabel: true },
    tooltip: { trigger: "axis", backgroundColor: "#1a1d27", borderColor: "#1c3550", textStyle: { color: "#e2e8f0", fontSize: 12 } },
    xAxis: { type: "category", data: labels, axisLabel: { color: "#8fa6bc", fontSize: 10, rotate: 0, hideOverlap: true, margin: 10 }, axisLine: { lineStyle: { color: "#1c3550" } } },
    yAxis: { type: "value", axisLabel: { color: "#8fa6bc", fontSize: 9 }, splitLine: { lineStyle: { color: "#1c3550" } } },
    series: [{ name: `${title} (${unit})`, type: "line", data: values, symbol: "none", connectNulls: false, sampling: "lttb", lineStyle: { color, width: 2 } }],
  };
  return <Card><div className="mb-2"><p className="text-xs font-medium uppercase tracking-wider text-[var(--color-text-muted)]">{title}</p><p className="text-xs text-[var(--color-text-muted)]">{unit}</p></div><ReactECharts option={option} style={{ height: "clamp(220px, 58vw, 280px)" }} notMerge /></Card>;
}
