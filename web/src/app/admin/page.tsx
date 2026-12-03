"use client";

import Link from "next/link";
import { HealthSummaryCard, PowerSummaryCard, QualitySummaryCard } from "@/components/admin/DashboardSummaries";
import { Badge } from "@/components/common/Badge";
import { Icon, type IconName } from "@/components/common/Icon";
import { useHealth } from "@/hooks/useHealth";
import { useLightningLatest } from "@/hooks/useLightningLatest";
import { LightningStatusBadge } from "@/components/lightning/LightningStatusBadge";
import { DEFAULT_NODE_ID, nodeLabel } from "@/lib/station";
import { nodeStatusLabel } from "@/lib/uiLabels";
import { formatRelativeFromIso } from "@/lib/realtime";

function SectionTile({ href, icon, title, description }: { href: string; icon: IconName; title: string; description: string }) {
  return (
    <Link href={href} className="group flex items-center gap-4 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)]/80 p-5 transition hover:-translate-y-0.5 hover:border-sea/60">
      <span className="grid h-11 w-11 place-items-center rounded-xl bg-sea/10 text-[var(--color-sea)]"><Icon name={icon} /></span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-[var(--color-text)]">{title}</p>
        <p className="mt-1 text-sm leading-6 text-[var(--color-text-muted)]">{description}</p>
      </div>
      <span className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-sea">Buka <Icon name="arrow" className="h-4 w-4 transition group-hover:translate-x-0.5" /></span>
    </Link>
  );
}

export default function AdminDashboardPage() {
  const health = useHealth(DEFAULT_NODE_ID);
  const lightning = useLightningLatest(DEFAULT_NODE_ID);

  return (
    <div className="flex flex-col gap-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--color-accent)]">Panel admin</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-[var(--color-text)] sm:text-3xl">Dashboard Administrator</h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--color-text-muted)]">Ringkasan teknis stasiun {nodeLabel(DEFAULT_NODE_ID)}. Buka setiap modul untuk detail, riwayat, dan ekspor data.</p>
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)]/80 px-5 py-4">
        <div className="flex items-center gap-2 text-sm">
          <span className="text-[var(--color-text-muted)]">Stasiun</span>
          {health.isLoading ? <span className="h-5 w-16 animate-pulse rounded-full bg-[var(--color-border)]" /> : <Badge variant={health.data?.station_status ?? "no_data"} label={nodeStatusLabel(health.data?.station_status)} />}
        </div>
        <div className="flex items-center gap-2 text-sm">
          <span className="text-[var(--color-text-muted)]">Sensor petir</span>
          {lightning.isLoading ? <span className="h-5 w-16 animate-pulse rounded-full bg-[var(--color-border)]" /> : <LightningStatusBadge status={lightning.data?.minute?.status ?? null} />}
        </div>
        {health.data?.updated_at_utc ? <span className="text-xs text-[var(--color-text-muted)] sm:ml-auto">Diperbarui {formatRelativeFromIso(health.data.updated_at_utc)}</span> : null}
      </div>

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <PowerSummaryCard />
        <HealthSummaryCard />
        <QualitySummaryCard />
      </div>

      <SectionTile href="/admin/siren" icon="siren" title="Sistem Peringatan" description="Kontrol FORT dan speaker, audio, preset, dan peringatan otomatis." />
    </div>
  );
}
