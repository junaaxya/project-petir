"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { BottomNav } from "@/components/common/BottomNav";
import { BrandMark } from "@/components/common/BrandMark";
import { InstitutionLogos } from "@/components/common/InstitutionLogos";
import { ResearchFooter } from "@/components/common/ResearchFooter";
import { PUBLIC_NAV, isNavActive } from "@/lib/navigation";
import type { SiteConfig } from "@/lib/siteConfig";

export function AppShell({ children, site }: { children: ReactNode; site: SiteConfig }) {
  const pathname = usePathname();

  if (pathname === "/petirlabs" || pathname.startsWith("/admin")) {
    return <>{children}</>;
  }

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-white/5 bg-[var(--color-bg)]/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6 lg:px-8">
          <BrandMark siteName={site.siteName} stationVersion={site.stationVersion} />
          <nav className="ml-6 hidden items-center gap-1 md:flex" aria-label="Navigasi utama">
            {PUBLIC_NAV.map((link) => {
              const active = isNavActive(pathname, link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                    active
                      ? "bg-accent/15 text-[var(--color-accent)]"
                      : "text-[var(--color-text-muted)] hover:bg-white/5 hover:text-[var(--color-text)]"
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <div className="hidden xl:block"><InstitutionLogos /></div>
          </div>
        </div>
        <div className="flex justify-center border-t border-white/5 py-1.5 xl:hidden">
          <InstitutionLogos />
        </div>
      </header>
      <main className="mx-auto max-w-7xl overflow-x-clip px-4 pb-10 pt-5 sm:px-6 sm:pb-14 sm:pt-8 lg:px-8">{children}</main>
      <ResearchFooter />
      <BottomNav />
    </>
  );
}
