"use client";

import { useQuery } from "@tanstack/react-query";
import { QueryErrorState } from "@/components/common/QueryState";
import { getWarningDevices } from "@/lib/api";
import { DEFAULT_NODE_ID } from "@/lib/station";
import type { DeviceHealth } from "@/lib/warning/types";
import { IntegrationBadge, Panel, formatWib } from "./ui";

const HEALTH: Record<DeviceHealth, { label: string; dot: string; text: string }> = {
  ready: { label: "Siap", dot: "bg-emerald-400", text: "text-emerald-300" },
  active: { label: "Aktif", dot: "bg-red-400 animate-pulse", text: "text-red-300" },
  fault: { label: "Gangguan", dot: "bg-red-500", text: "text-red-300" },
  unknown: { label: "Belum terverifikasi", dot: "bg-slate-400", text: "text-slate-300" },
};

const DEVICE_LABELS = {
  relay: "Relay GPIO17",
  fort: "Sirine FORT 12V",
  speaker: "Horn speaker NSH-90",
  soundcard: "USB sound card",
  as3935: "Sensor petir AS3935",
} as const;

export function DeviceStatusPanel() {
  const query = useQuery({
    queryKey: ["warning", "devices", DEFAULT_NODE_ID],
    queryFn: () => getWarningDevices(DEFAULT_NODE_ID),
    refetchInterval: 15_000,
  });

  const devices = query.data
    ? (Object.keys(DEVICE_LABELS) as Array<keyof typeof DEVICE_LABELS>).map((id) => ({ id, name: DEVICE_LABELS[id], ...query.data[id] }))
    : [];

  return (
    <Panel title="Status perangkat" description="Status tersimpan dari backend; nilai unknown tidak dianggap siap." badge={<IntegrationBadge kind="live" />}>
      {query.isError ? (
        <QueryErrorState error={query.error} onRetry={() => query.refetch()} label="Status perangkat peringatan" />
      ) : query.isLoading ? (
        <div className="h-28 animate-pulse rounded-xl bg-[var(--color-border)]" />
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {devices.map((device) => {
            const health = HEALTH[device.health];
            return (
              <li key={device.id} className="flex items-start gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)]/50 p-3">
                <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${health.dot}`} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-[var(--color-text)]">{device.name}</span>
                    <span className={`text-xs font-semibold ${health.text}`}>{health.label}</span>
                  </span>
                  <span className="block text-xs text-[var(--color-text-muted)]">{device.detail ?? "Belum ada heartbeat perangkat."}</span>
                  {device.updatedAt ? <span className="block text-[11px] text-[var(--color-text-muted)]">Diperbarui {formatWib(device.updatedAt)}</span> : null}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
