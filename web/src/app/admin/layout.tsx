"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AdminGate } from "@/components/admin/AdminGate";
import { BrandMark } from "@/components/common/BrandMark";
import { Icon } from "@/components/common/Icon";
import { useSiteConfig } from "@/components/common/SiteConfigProvider";
import { endAdminSession } from "@/lib/adminAuth";
import { ADMIN_NAV, isNavActive } from "@/lib/navigation";

function SidebarContent({ pathname, onNavigate, onLogout }: { pathname: string; onNavigate?: () => void; onLogout: () => void }) {
  return (
    <>
      <p className="mt-8 px-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--color-text-muted)]">Panel admin</p>
      <nav className="mt-3 flex flex-col gap-1" aria-label="Navigasi admin">
        {ADMIN_NAV.map((link) => {
          const active = isNavActive(pathname, link.href);
          return (
            <Link
              key={link.href}
              href={link.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors ${
                active ? "bg-sea/15 text-sea" : "text-[var(--color-text-muted)] hover:bg-white/5 hover:text-[var(--color-text)]"
              }`}
            >
              <Icon name={link.icon} className="h-[18px] w-[18px]" />
              {link.label}
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto flex flex-col gap-1 border-t border-white/5 pt-4">
        <Link href="/" onClick={onNavigate} className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm text-[var(--color-text-muted)] hover:bg-white/5 hover:text-[var(--color-text)]">
          <Icon name="home" className="h-[18px] w-[18px]" />
          Situs publik
        </Link>
        <button type="button" onClick={onLogout} className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-left text-sm text-[var(--color-text-muted)] hover:bg-red-500/10 hover:text-red-300">
          <Icon name="logout" className="h-[18px] w-[18px]" />
          Keluar
        </button>
      </div>
    </>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const site = useSiteConfig();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDrawerOpen(false);
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [drawerOpen]);

  if (pathname === "/admin/login") return <>{children}</>;

  const logout = () => {
    setDrawerOpen(false);
    endAdminSession();
    router.replace("/admin/login");
  };
  const current = ADMIN_NAV.find((link) => isNavActive(pathname, link.href));

  return (
    <AdminGate>
      <div className="min-h-screen lg:grid lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="sticky top-0 hidden h-screen flex-col border-r border-white/5 bg-[var(--color-surface)]/60 p-5 backdrop-blur lg:flex">
          <BrandMark siteName={site.siteName} stationVersion={site.stationVersion} href="/admin" />
          <SidebarContent pathname={pathname} onLogout={logout} />
        </aside>

        <div className="min-w-0">
          <header className="sticky top-0 z-30 border-b border-white/5 bg-[var(--color-bg)]/85 backdrop-blur-xl lg:hidden">
            <div className="flex h-14 items-center gap-3 px-3">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Buka menu admin"
                aria-expanded={drawerOpen}
                aria-controls="admin-drawer"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[var(--color-border)] text-[var(--color-text)] transition hover:bg-white/5"
              >
                <Icon name="menu" className="h-5 w-5" />
              </button>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--color-text-muted)]">Panel admin</p>
                <p className="truncate text-sm font-bold text-[var(--color-text)]">{current?.label ?? "Dashboard"}</p>
              </div>
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-accent to-orange-500 text-slate-950" aria-hidden="true">
                <Icon name="bolt" className="h-5 w-5" />
              </span>
            </div>
          </header>

          <div
            className={`fixed inset-0 z-40 bg-black/60 backdrop-blur-sm transition-opacity duration-300 lg:hidden ${drawerOpen ? "opacity-100" : "pointer-events-none opacity-0"}`}
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside
            id="admin-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Menu admin"
            inert={!drawerOpen}
            className={`fixed inset-y-0 left-0 z-50 flex w-[82%] max-w-[300px] flex-col border-r border-white/10 bg-[var(--color-surface)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl transition-transform duration-300 ease-out lg:hidden ${
              drawerOpen ? "translate-x-0" : "-translate-x-full"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <BrandMark siteName={site.siteName} href="/admin" />
              <button type="button" onClick={() => setDrawerOpen(false)} aria-label="Tutup menu" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[var(--color-text-muted)] hover:bg-white/5 hover:text-[var(--color-text)]">
                <Icon name="close" className="h-5 w-5" />
              </button>
            </div>
            <SidebarContent pathname={pathname} onNavigate={() => setDrawerOpen(false)} onLogout={logout} />
          </aside>

          <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-10 lg:py-10">{children}</main>
        </div>
      </div>
    </AdminGate>
  );
}
