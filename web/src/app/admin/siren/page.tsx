"use client";

import { VoiceGeneratorPanel } from "@/components/warning/VoiceGeneratorPanel";
import { Suspense } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Icon } from "@/components/common/Icon";
import { SirenAuditPanel } from "@/components/overview/SirenAuditPanel";
import { ActivationHistoryPanel } from "@/components/warning/ActivationHistoryPanel";
import { AudioLibraryPanel } from "@/components/warning/AudioLibraryPanel";
import { AutoAlertPanel } from "@/components/warning/AutoAlertPanel";
import { DeviceStatusPanel } from "@/components/warning/DeviceStatusPanel";
import { ManualControlPanel } from "@/components/warning/ManualControlPanel";
import { SequencePanel } from "@/components/warning/SequencePanel";
import { IntegrationBadge } from "@/components/warning/ui";
import { WarningStoreProvider } from "@/components/warning/WarningStore";
import { DEFAULT_NODE_ID, nodeLabel } from "@/lib/station";

const TABS = [
  { id: "control", label: "Kontrol", long: "Kontrol", icon: "siren" },
  { id: "audio", label: "Audio", long: "Audio", icon: "wave" },
  { id: "sequence", label: "Urutan", long: "Urutan & preset", icon: "list" },
  { id: "auto", label: "Otomatis", long: "Otomatis", icon: "bolt" },
  { id: "history", label: "Riwayat", long: "Riwayat", icon: "grid" },
] as const;

type TabId = (typeof TABS)[number]["id"];

function WarningSystemContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const raw = searchParams.get("tab");
  const tab: TabId = TABS.some((t) => t.id === raw) ? (raw as TabId) : "control";

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-accent">Panel admin</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-[var(--color-text)] sm:text-3xl">Sistem Peringatan</h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--color-text-muted)]">2× sirine FORT 12V (satu relay GPIO17) dan horn speaker NSH-90 di stasiun {nodeLabel(DEFAULT_NODE_ID)}.</p>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-fuchsia-400/30 bg-fuchsia-400/5 p-4 sm:flex-row sm:items-center">
        <Icon name="shield" className="h-6 w-6 shrink-0 text-fuchsia-300" />
        <p className="flex-1 text-sm text-[var(--color-text-muted)]">
          <span className="font-semibold text-[var(--color-text)]">Mode pengembangan.</span> Kontrol, audio, preset, dan peringatan otomatis masih simulasi. Tidak ada perintah yang dikirim ke perangkat dan sirine fisik tidak akan berbunyi.
        </p>
        <div className="flex flex-wrap gap-2"><IntegrationBadge kind="readonly" /><IntegrationBadge kind="simulated" /></div>
      </div>

      <div role="tablist" aria-label="Bagian sistem peringatan" className="grid grid-cols-5 gap-1 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)]/80 p-1 lg:inline-grid lg:w-auto lg:self-start">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => router.replace(t.id === "control" ? pathname : `${pathname}?tab=${t.id}`, { scroll: false })}
            className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[11px] font-medium transition sm:min-h-11 sm:flex-row sm:gap-2 sm:px-3 sm:text-sm ${tab === t.id ? "bg-sea/15 text-sea" : "text-[var(--color-text-muted)] hover:bg-white/5 hover:text-[var(--color-text)]"}`}
          >
            <Icon name={t.icon} className="h-5 w-5 shrink-0 sm:h-4 sm:w-4" />
            <span className="truncate sm:hidden">{t.label}</span>
            <span className="hidden truncate sm:inline">{t.long}</span>
          </button>
        ))}
      </div>

      <div role="tabpanel" className="flex flex-col gap-6">
        {tab === "control" ? <><ManualControlPanel /><DeviceStatusPanel /></> : null}
        {tab === "audio" ? <><VoiceGeneratorPanel /><AudioLibraryPanel /></> : null}
        {tab === "sequence" ? <SequencePanel /> : null}
        {tab === "auto" ? <AutoAlertPanel /> : null}
        {tab === "history" ? (
          <>
            <ActivationHistoryPanel />
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-[var(--color-text)]">Uji audit sirine (backend)</h2>
                <IntegrationBadge kind="readonly" />
              </div>
              <SirenAuditPanel node={DEFAULT_NODE_ID} />
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}

export default function WarningSystemPage() {
  return (
    <WarningStoreProvider>
      <Suspense fallback={null}>
        <WarningSystemContent />
      </Suspense>
    </WarningStoreProvider>
  );
}
