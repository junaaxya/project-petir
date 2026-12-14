"use client";

import dynamic from "next/dynamic";
import type { HistoryPoint } from "@/lib/types";
import { getHumidity, getIlluminance, getPressure } from "@/lib/chart-fields";
import { EmptyState } from "@/components/common/EmptyState";
import { Card } from "@/components/common/Card";

const ReactECharts = dynamic(() => import("echarts-for-react"), { ssr: false });

interface HumidityPressureChartProps {
  series: HistoryPoint[];
  loading: boolean;
}

export function HumidityPressureChart({ series, loading }: HumidityPressureChartProps) {
  if (loading) {
    return (
      <Card>
        <div className="h-56 animate-pulse rounded bg-[var(--color-border)]" />
      </Card>
    );
  }

  if (series.length === 0) {
    return (
      <Card>
        <p className="mb-2 text-xs font-medium uppercase tracking-wider text-[var(--color-text-muted)]">
          Kelembapan · Tekanan · Cahaya
        </p>
        <EmptyState message="Tidak ada data di rentang ini" detail="Data akan muncul setelah sensor kembali sinkron." />
      </Card>
    );
  }

  const buckets = series.map((p) =>
    new Date(p.bucket as string).toLocaleString("id-ID", {
      timeZone: "Asia/Jakarta",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }),
  );
  const rows = series as (HistoryPoint & Record<string, unknown>)[];
  const humids = rows.map((p) => getHumidity(p));
  const pressures = rows.map((p) => getPressure(p));
  const illums = rows.map((p) => getIlluminance(p));

  const option = {
    backgroundColor: "transparent",
    grid: { top: 64, right: 8, bottom: 8, left: 8, containLabel: true },
    tooltip: {
      trigger: "axis",
      backgroundColor: "#1a1d27",
      borderColor: "#1c3550",
      textStyle: { color: "#e2e8f0", fontSize: 12 },
    },
    legend: {
      type: "scroll",
      orient: "horizontal",
      data: ["Kelembapan (%)", "Tekanan (hPa)", "Cahaya (lx)"],
      textStyle: { color: "#8fa6bc", fontSize: 10 },
      top: 0,
      left: 0,
      right: 0,
      itemWidth: 10,
      itemHeight: 6,
    },
    xAxis: {
      type: "category",
      data: buckets,
      axisLine: { lineStyle: { color: "#1c3550" } },
      axisLabel: { color: "#8fa6bc", fontSize: 10, rotate: 0, hideOverlap: true, margin: 10 },
      splitLine: { show: false },
    },
    yAxis: [
      {
        type: "value",
        name: "",
        nameTextStyle: { color: "#8fa6bc", fontSize: 10 },
        axisLabel: { color: "#8fa6bc", fontSize: 9 },
        axisLine: { show: false },
        splitLine: { lineStyle: { color: "#1c3550" } },
        min: 0,
        max: 100,
      },
      {
        type: "value",
        name: "",
        nameTextStyle: { color: "#8fa6bc", fontSize: 10 },
        axisLabel: { color: "#8fa6bc", fontSize: 9 },
        axisLine: { show: false },
        splitLine: { show: false },
      },
      {
        type: "value",
        name: "",
        nameTextStyle: { color: "#8fa6bc", fontSize: 10 },
        axisLabel: { show: false },
        axisLine: { show: false },
        splitLine: { show: false },
        position: "right",
      },
    ],
    series: [
      {
        name: "Kelembapan (%)",
        type: "line",
        data: humids,
        yAxisIndex: 0,
        smooth: true,
        symbol: "none",
        lineStyle: { color: "#38bdf8", width: 2 },
        areaStyle: { color: "rgba(56,189,248,0.06)" },
        connectNulls: false,
      },
      {
        name: "Tekanan (hPa)",
        type: "line",
        data: pressures,
        yAxisIndex: 1,
        smooth: true,
        symbol: "none",
        lineStyle: { color: "#a78bfa", width: 2 },
        connectNulls: false,
      },
      {
        name: "Cahaya (lx)",
        type: "line",
        data: illums,
        yAxisIndex: 2,
        smooth: true,
        symbol: "none",
        lineStyle: { color: "#fbbf24", width: 1.5, type: "dashed" },
        connectNulls: false,
      },
    ],
  };

  return (
    <Card>
      <p className="mb-2 text-xs font-medium uppercase tracking-wider text-[var(--color-text-muted)]">
        Kelembapan · Tekanan · Cahaya
      </p>
      <ReactECharts option={option} style={{ height: "clamp(220px, 58vw, 280px)" }} notMerge />
    </Card>
  );
}
