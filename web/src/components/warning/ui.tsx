import type { ReactNode } from "react";

export function IntegrationBadge({ kind }: { kind: "live" | "readonly" | "simulated" }) {
  const map = {
    live: { label: "Terintegrasi", cls: "border-emerald-400/40 bg-emerald-400/10 text-emerald-300" },
    readonly: { label: "Terintegrasi · baca saja", cls: "border-sky-400/40 bg-sky-400/10 text-sky-300" },
    simulated: { label: "Simulasi · data mock", cls: "border-fuchsia-400/40 bg-fuchsia-400/10 text-fuchsia-300" },
  } as const;
  const item = map[kind];
  return <span className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${item.cls}`}>{item.label}</span>;
}

export function Panel({ title, description, badge, actions, children }: { title: string; description?: string; badge?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)]/80 p-4 sm:p-6">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-[var(--color-text)] sm:text-lg">{title}</h2>
            {badge}
          </div>
          {description ? <p className="mt-1 text-sm text-[var(--color-text-muted)]">{description}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap gap-2">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}

export function Field({ label, hint, htmlFor, children }: { label: string; hint?: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium text-[var(--color-text)]">{label}</label>
      {children}
      {hint ? <p className="text-xs text-[var(--color-text-muted)]">{hint}</p> : null}
    </div>
  );
}

export const inputCls =
  "min-h-11 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 text-sm text-[var(--color-text)] [color-scheme:dark] focus:border-sea focus:outline-none disabled:opacity-50";

export const btnPrimary =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-bold text-slate-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50";
export const btnDanger =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-red-500 px-4 text-sm font-bold text-white transition hover:bg-red-400 disabled:cursor-not-allowed disabled:opacity-50";
export const btnGhost =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-[var(--color-border)] bg-white/[0.03] px-3 text-sm font-medium text-[var(--color-text)] transition hover:border-sea/50 hover:bg-sea/10 disabled:cursor-not-allowed disabled:opacity-50";

export function RangeField({ id, label, value, min, max, unit, onChange, disabled }: { id: string; label: string; value: number; min: number; max: number; unit: string; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <Field label={label} htmlFor={id}>
      <div className="flex items-center gap-3">
        <input id={id} type="range" min={min} max={max} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[#fbbf24]" />
        <span className="w-16 shrink-0 text-right font-mono text-sm tabular-nums text-[var(--color-text)]">{value}{unit}</span>
      </div>
    </Field>
  );
}

export function ConfirmDialog({ open, title, children, confirmLabel, onConfirm, onCancel, danger }: { open: boolean; title: string; children: ReactNode; confirmLabel: string; onConfirm: () => void; onCancel: () => void; danger?: boolean }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-black/60 p-4 backdrop-blur-sm sm:place-items-center" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
      <div className="w-full max-w-md rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-2xl">
        <h3 id="confirm-title" className="text-lg font-bold text-[var(--color-text)]">{title}</h3>
        <div className="mt-3 text-sm leading-6 text-[var(--color-text-muted)]">{children}</div>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className={btnGhost} onClick={onCancel} autoFocus>Batal</button>
          <button type="button" className={danger ? btnDanger : btnPrimary} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}

export function formatWib(iso: string): string {
  return new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) + " WIB";
}

export function formatBytes(bytes: number): string {
  return bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(0)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function formatSec(sec: number | null): string {
  if (sec == null) return "—";
  const s = Math.round(sec);
  return s < 60 ? `${s} dtk` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export const btnSmall =
  "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-white/[0.03] px-3 text-xs font-medium text-[var(--color-text)] transition hover:border-sea/50 hover:bg-sea/10 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm";
