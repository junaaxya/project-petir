"use client";

import { Suspense, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { BrandMark } from "@/components/common/BrandMark";
import { Icon } from "@/components/common/Icon";
import { useSiteConfig } from "@/components/common/SiteConfigProvider";
import { ApiRequestError, verifyAdminAccess } from "@/lib/api";
import { startAdminSession } from "@/lib/adminAuth";

function safeNext(value: string | null): string {
  return value && value.startsWith("/admin") && !value.startsWith("/admin/login") ? value : "/admin";
}

function loginErrorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) {
    if (error.status === 401) return "Kunci akses tidak valid. Periksa kembali lalu coba lagi.";
    if (error.status === 403) return "Kunci ini tidak memiliki izin Administrator.";
    if (error.status === 503) return "Layanan akses admin sedang tidak tersedia di server.";
    return `Server menolak permintaan (HTTP ${error.status}).`;
  }
  return "Tidak dapat terhubung ke server. Periksa koneksi Anda.";
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const site = useSiteConfig();
  const [key, setKey] = useState("");
  const [reveal, setReveal] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    const trimmed = key.trim();
    try {
      await verifyAdminAccess(trimmed || undefined);
      startAdminSession(trimmed || null);
      router.replace(safeNext(searchParams.get("next")));
    } catch (err) {
      setError(trimmed ? loginErrorMessage(err) : "Masukkan kunci akses admin untuk melanjutkan.");
      setPending(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden overflow-hidden lg:block">
        <Image src="/petir2/station-harbor.jpg" alt="Ilustrasi stasiun PETIR di dermaga nelayan" fill priority sizes="55vw" className="object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-[var(--color-bg)] via-[var(--color-bg)]/40 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-12">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--color-accent)]">Panel Administrator</p>
          <p className="mt-3 max-w-md text-3xl font-bold leading-tight text-white">Kelola kesehatan stasiun, daya, dan kualitas data dari satu tempat.</p>
        </div>
      </div>

      <div className="flex flex-col px-6 py-8 sm:px-12">
        <BrandMark siteName={site.siteName} stationVersion={site.stationVersion} />
        <div className="my-auto w-full max-w-sm self-center py-12">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-sea/15 text-[var(--color-sea)]">
            <Icon name="lock" className="h-6 w-6" />
          </span>
          <h1 className="mt-6 text-2xl font-bold tracking-tight text-[var(--color-text)]">Masuk Admin</h1>
          <p className="mt-2 text-sm leading-6 text-[var(--color-text-muted)]">
            Gunakan kunci akses Administrator yang diberikan pengelola stasiun. Kunci hanya disimpan selama tab ini terbuka.
          </p>

          <form onSubmit={submit} className="mt-8 flex flex-col gap-4" noValidate>
            <div className="flex flex-col gap-2">
              <label htmlFor="admin-key" className="text-sm font-medium text-[var(--color-text)]">Kunci akses</label>
              <div className="flex items-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] focus-within:border-[var(--color-sea)]">
                <input
                  id="admin-key"
                  type={reveal ? "text" : "password"}
                  autoComplete="current-password"
                  value={key}
                  onChange={(event) => setKey(event.target.value)}
                  placeholder="••••••••••••"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? "admin-key-error" : undefined}
                  className="min-h-12 w-full bg-transparent px-4 text-sm text-[var(--color-text)] placeholder:text-[var(--color-text-muted)]/50 focus:outline-none"
                />
                <button type="button" onClick={() => setReveal((v) => !v)} className="px-4 text-xs font-medium text-[var(--color-text-muted)] hover:text-[var(--color-text)]">
                  {reveal ? "Sembunyikan" : "Tampilkan"}
                </button>
              </div>
              {error ? (
                <p id="admin-key-error" role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>
              ) : null}
            </div>
            <button
              type="submit"
              disabled={pending}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[var(--color-accent)] px-5 text-sm font-bold text-slate-950 transition hover:brightness-110 disabled:opacity-60"
            >
              {pending ? "Memeriksa…" : "Masuk"}
              {!pending ? <Icon name="arrow" className="h-4 w-4" /> : null}
            </button>
          </form>

          <Link href="/" className="mt-8 inline-flex text-sm text-[var(--color-text-muted)] hover:text-[var(--color-text)]">← Kembali ke situs publik</Link>
        </div>
      </div>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
