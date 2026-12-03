"use client";

import Link from "next/link";
import { LightningEventsTable } from "@/components/lightning/LightningEventsTable";
import { QueryErrorState } from "@/components/common/QueryState";
import { useLatestLightningEvents } from "@/hooks/useLightningEvents";
import { DEFAULT_NODE_ID } from "@/lib/station";

export default function LatestEventsPage() {
  const eventsQuery = useLatestLightningEvents(DEFAULT_NODE_ID);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/" className="text-sm text-[var(--color-text-muted)] hover:text-[var(--color-text)]">← Ringkasan</Link>
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-[var(--color-text)] sm:text-3xl">Kejadian Terbaru</h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--color-text-muted)]">
          Daftar 20 kejadian terbaru yang terekam sensor petir. Untuk mencari berdasarkan rentang tanggal, buka{" "}
          <Link href="/lightning" className="font-medium text-[var(--color-sea)] hover:underline">halaman Petir</Link>.
        </p>
      </div>

      {eventsQuery.isError ? (
        <QueryErrorState error={eventsQuery.error} onRetry={() => eventsQuery.refetch()} label="Kejadian petir" />
      ) : (
        <LightningEventsTable
          items={eventsQuery.data?.items ?? []}
          loading={eventsQuery.isLoading}
          pagination={null}
          title="Kejadian Terbaru"
          detail="Event terbaru sensor, tidak dibatasi filter rentang waktu"
        />
      )}
    </div>
  );
}
