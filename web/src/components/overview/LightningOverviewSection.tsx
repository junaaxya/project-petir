"use client";

import Link from "next/link";
import { Icon } from "@/components/common/Icon";
import { Card } from "@/components/common/Card";
import { Badge } from "@/components/common/Badge";
import { LastEventCard } from "@/components/lightning/LastEventCard";
import { LightningStatusBadge } from "@/components/lightning/LightningStatusBadge";
import type { LightningLatestResponse } from "@/lib/api";
import type { NodeStatus } from "@/lib/types";
import { isRealtimeUnavailable, realtimeSnapshotDetail } from "@/lib/realtime";

interface LightningOverviewSectionProps {
  lightning: LightningLatestResponse | undefined;
  lightningLoading: boolean;
  nodeStatus: NodeStatus | undefined;
}

function CountStat({ label, value }: { label: string; value: number | null | undefined }) {
  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)]/70 px-3 py-2">
      <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--color-text-muted)]">{label}</p>
      <p className="mt-1 text-lg font-semibold text-[var(--color-text)]">{value ?? "—"}</p>
    </div>
  );
}

export function LightningOverviewSection({ lightning, lightningLoading, nodeStatus }: LightningOverviewSectionProps) {
  const minute = lightning?.minute ?? null;
  const realtimeUnavailable = isRealtimeUnavailable(nodeStatus);
  const snapshotDetail = realtimeSnapshotDetail(nodeStatus, minute?.minute_utc);
  const hasValidObservation = minute != null && minute.status != null && minute.status !== "no_data";

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-end justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent/15 text-[var(--color-accent)]"><Icon name="bolt" /></span>
          <div>
            <h2 className="text-lg font-bold tracking-tight text-[var(--color-text)]">Petir Saat Ini</h2>
            <p className="text-sm text-[var(--color-text-muted)]">Status sensor petir menit terakhir</p>
          </div>
        </div>
        <Link
          href="/lightning"
          className="shrink-0 text-sm font-medium text-[var(--color-sea)] hover:underline"
        >
          Detail →
        </Link>
      </div>

      <div className="flex flex-col gap-4">
        <Card className="flex flex-col gap-4">
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-2">
              <p className="text-xs font-medium uppercase tracking-wider text-[var(--color-text-muted)]">
                Status Petir
              </p>
              {lightningLoading ? (
                <div className="h-10 w-36 animate-pulse rounded-2xl bg-[var(--color-border)]" />
              ) : realtimeUnavailable ? (
                <Badge variant="offline" label="Offline" />
              ) : (
                <LightningStatusBadge status={minute?.status ?? null} large />
              )}
            </div>

            <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)]/60 px-3 py-2 text-sm text-[var(--color-text-muted)]">
              {lightningLoading ? (
                <div className="h-10 w-48 animate-pulse rounded bg-[var(--color-border)]" />
              ) : realtimeUnavailable ? (
                <>
                  <p className="font-medium text-[var(--color-text)]">Sensor sedang offline</p>
                  <p>{snapshotDetail ?? "Status realtime belum tersedia."}</p>
                </>
              ) : !hasValidObservation ? (
                <>
                  <p className="font-medium text-[var(--color-text)]">Belum ada pengamatan petir yang valid</p>
                  <p>Jumlah kejadian tetap ditampilkan sebagai tanda pisah, bukan nol.</p>
                </>
              ) : minute.last_event_ts_utc ? (
                <>
                  <p className="font-medium text-[var(--color-text)]">Aktivitas terbaru terdeteksi</p>
                  <p>
                    {minute.last_distance_km != null ? `${minute.last_distance_km} km` : "Jarak tidak diketahui"}
                    {" • "}
                    {snapshotDetail ?? `Diperbarui ${new Date(minute.last_event_ts_utc).toLocaleTimeString("id-ID", {
                      timeZone: "Asia/Jakarta",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}`}
                  </p>
                </>
              ) : (
                <>
                  <p className="font-medium text-[var(--color-text)]">Belum ada kejadian terbaru</p>
                  <p>Pantau status di bawah untuk melihat aktivitas petir, gangguan, atau derau terbaru.</p>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <CountStat label="Petir" value={minute?.lightning_count} />
            <CountStat label="Gangguan" value={minute?.disturber_count} />
            <CountStat label="Derau" value={minute?.noise_event_count} />
          </div>

        </Card>

        <LastEventCard minute={minute} loading={lightningLoading} offlineDetail={snapshotDetail} />

        <Link
          href="/kejadian"
          className="group flex items-center justify-between gap-4 rounded-2xl border border-accent/30 bg-accent/10 p-4 transition hover:border-accent/70"
        >
          <span className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent/15 text-[var(--color-accent)]"><Icon name="list" /></span>
            <span>
              <span className="block font-semibold text-[var(--color-text)]">Riwayat Kejadian Terbaru</span>
              <span className="block text-sm text-[var(--color-text-muted)]">Daftar sambaran, gangguan, dan derau</span>
            </span>
          </span>
          <Icon name="arrow" className="h-5 w-5 shrink-0 text-[var(--color-accent)] transition group-hover:translate-x-1" />
        </Link>
      </div>

    </section>
  );
}
