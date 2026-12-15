"use client";

import Link from "next/link";
import { useId, useState } from "react";

interface ExportAccessGateProps {
  className?: string;
}

export function ExportAccessGate({ className = "" }: ExportAccessGateProps) {
  const [open, setOpen] = useState(false);
  const titleId = useId();

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`shrink-0 self-start rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1.5 text-xs font-medium text-[var(--color-text)] transition-colors hover:border-sea hover:text-sea sm:self-auto sm:py-1 ${className}`}
      >
        Ekspor data
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          className="fixed inset-0 z-50 grid place-items-center bg-slate-950/70 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-xl sm:p-6">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-sea">Akses terbatas</p>
            <h2 id={titleId} className="mt-1 text-lg font-bold text-[var(--color-text)]">
              Ekspor data memerlukan akses
            </h2>
            <p className="mt-3 text-sm leading-6 text-[var(--color-text-muted)]">
              File data tidak tersedia untuk unduhan publik. Untuk meminta akses atau kode ekspor, hubungi Aslabkom melalui kanal resmi pada halaman Contact Us.
            </p>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="min-h-11 rounded-xl border border-[var(--color-border)] px-4 text-sm font-semibold text-[var(--color-text)] transition hover:border-sea"
              >
                Tutup
              </button>
              <Link
                href="/contact"
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-accent px-4 text-sm font-bold text-slate-950 transition hover:brightness-110"
              >
                Hubungi Aslabkom
              </Link>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
