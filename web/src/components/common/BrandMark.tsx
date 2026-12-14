import Link from "next/link";

export function BrandMark({ siteName, stationVersion, href = "/" }: { siteName: string; stationVersion?: string; href?: string }) {
  return (
    <Link href={href} className="flex min-w-0 items-center gap-3" aria-label={`${siteName} — beranda`}>
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[var(--color-accent)] to-orange-500 text-slate-950 shadow-lg shadow-amber-500/20">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></svg>
      </span>
      <span className="min-w-0 leading-tight">
        <span className="block text-[15px] font-extrabold tracking-tight text-[var(--color-text)]">PETIR</span>
        <span className="block truncate text-[11px] text-[var(--color-text-muted)]">
          {siteName === "PetirDashboard" ? "Monitoring cuaca & petir" : siteName}
          {stationVersion ? ` · ${stationVersion}` : ""}
        </span>
      </span>
    </Link>
  );
}
