"use client";

import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { hasAdminSession } from "@/lib/adminAuth";

function subscribeNoop(): () => void {
  return () => undefined;
}

export function AdminGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const allowed = useSyncExternalStore(subscribeNoop, hasAdminSession, () => false);

  useEffect(() => {
    if (hasAdminSession()) return;
    router.replace(`/admin/login?next=${encodeURIComponent(pathname)}`);
  }, [pathname, router]);

  if (!allowed) {
    return (
      <div className="grid min-h-[50vh] place-items-center" role="status">
        <span className="text-sm text-[var(--color-text-muted)]">Memeriksa akses admin…</span>
      </div>
    );
  }
  return <>{children}</>;
}
