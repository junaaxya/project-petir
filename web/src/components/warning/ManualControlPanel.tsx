"use client";

import { Icon } from "@/components/common/Icon";
import { IntegrationBadge, Panel, btnPrimary, inputCls } from "./ui";
import { useWarningStore } from "./WarningStore";

export function ManualControlPanel() {
  const { presets } = useWarningStore();

  return (
    <Panel
      title="Kontrol manual"
      description="Konfigurasi dibaca dari backend; aktuasi fisik dikunci sampai ada perintah terpisah."
      badge={<IntegrationBadge kind="live" />}
    >
      <div className="mb-5 flex gap-3 rounded-xl border border-amber-400/40 bg-amber-400/10 p-4 text-sm text-amber-100">
        <Icon name="shield" className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
        <div>
          <p className="font-semibold">Aktivasi fisik dinonaktifkan</p>
          <p className="mt-1 text-amber-100/80">Server memakai kill-switch <code>WARNING_COMMANDS_ENABLED=false</code>. Panel ini tidak memiliki pemanggilan API untuk membuat atau menghentikan command.</p>
        </div>
      </div>

      <fieldset disabled className="grid gap-4 opacity-60 sm:grid-cols-2">
        <label className="text-sm text-[var(--color-text-muted)]">
          Mode
          <select className={`${inputCls} mt-2`} defaultValue="both">
            <option value="both">Sirine + speaker</option>
            <option value="siren">Sirine saja</option>
            <option value="speaker">Speaker saja</option>
          </select>
        </label>
        <label className="text-sm text-[var(--color-text-muted)]">
          Preset
          <select className={`${inputCls} mt-2`} defaultValue={presets[0]?.id ?? ""}>
            {!presets.length ? <option value="">Belum ada preset</option> : null}
            {presets.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
          </select>
        </label>
      </fieldset>

      <div className="mt-5 flex justify-end">
        <button type="button" disabled className={btnPrimary} title="Menunggu izin uji fisik">
          <Icon name="shield" className="h-4 w-4" /> Aktivasi terkunci
        </button>
      </div>
    </Panel>
  );
}
