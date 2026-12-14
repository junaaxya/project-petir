import type { Metadata } from "next";
import Link from "next/link";
import { Icon, type IconName } from "@/components/common/Icon";
import { PageHeader } from "@/components/common/PageHeader";

export const metadata: Metadata = {
  title: "Contact Us · PETIR",
  description: "Profil pengembang dan kontak Aslabkom, Laboratorium Komputer Universitas Muhammadiyah Bangka Belitung.",
};

const CONTACTS: { href: string; label: string; handle: string; description: string; icon: IconName }[] = [
  {
    href: "https://www.instagram.com/labkom_unmuhbabel",
    label: "Instagram",
    handle: "@labkom_unmuhbabel",
    description: "Kabar kegiatan dan informasi terbaru laboratorium.",
    icon: "instagram",
  },
  {
    href: "https://lab-ilkom.my.id",
    label: "Website",
    handle: "lab-ilkom.my.id",
    description: "Profil laboratorium, layanan, dan proyek lainnya.",
    icon: "globe",
  },
];

const BUILT: { title: string; detail: string; icon: IconName }[] = [
  { title: "Stasiun sensor", detail: "Sensor cuaca dan pendeteksi petir di tiang lapangan Desa Nelayan, Sungailiat.", icon: "bolt" },
  { title: "Pengolahan data", detail: "Raspberry Pi di lokasi mengirim data ke server laboratorium secara berkala.", icon: "cloud" },
  { title: "Dashboard publik", detail: "Halaman ini: ringkasan cuaca, status petir, dan riwayat yang bisa dibuka siapa saja.", icon: "grid" },
  { title: "Sistem peringatan", detail: "Sirine dan pengeras suara untuk imbauan dini kepada warga dan nelayan.", icon: "siren" },
];

export default function ContactPage() {
  return (
    <div className="flex flex-col gap-8 sm:gap-10">
      <PageHeader
        eyebrow="Contact Us"
        title="Hubungi Aslabkom"
        description="PETIR dikembangkan oleh Aslabkom, asisten Laboratorium Komputer Universitas Muhammadiyah Bangka Belitung, untuk membantu warga dan nelayan Desa Nelayan, Sungailiat memantau cuaca dan petir."
      />

      <section aria-labelledby="kontak" className="flex flex-col gap-4">
        <h2 id="kontak" className="text-lg font-bold tracking-tight text-[var(--color-text)]">Kanal resmi</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {CONTACTS.map((c) => (
            <a
              key={c.href}
              href={c.href}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-center gap-4 rounded-2xl border border-[var(--color-border)] bg-panel/80 p-4 transition hover:border-sea/60 hover:bg-sea/5 sm:p-5"
            >
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-sea/15 text-sea">
                <Icon name={c.icon} className="h-6 w-6" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-semibold uppercase tracking-[0.14em] text-[var(--color-text-muted)]">{c.label}</span>
                <span className="block truncate text-base font-semibold text-[var(--color-text)]">{c.handle}</span>
                <span className="mt-0.5 block text-sm text-[var(--color-text-muted)]">{c.description}</span>
              </span>
              <Icon name="external" className="h-5 w-5 shrink-0 text-[var(--color-text-muted)] transition group-hover:text-sea" />
            </a>
          ))}
        </div>
      </section>

      <section aria-labelledby="dibangun" className="flex flex-col gap-4">
        <h2 id="dibangun" className="text-lg font-bold tracking-tight text-[var(--color-text)]">Yang kami bangun</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {BUILT.map((b) => (
            <div key={b.title} className="rounded-2xl border border-[var(--color-border)] bg-panel/60 p-4 sm:p-5">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-accent/15 text-accent">
                <Icon name={b.icon} />
              </span>
              <p className="mt-3 font-semibold text-[var(--color-text)]">{b.title}</p>
              <p className="mt-1 text-sm leading-6 text-[var(--color-text-muted)]">{b.detail}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-4 rounded-2xl border border-accent/30 bg-accent/10 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <p className="font-semibold text-[var(--color-text)]">Ingin melihat kondisi terkini?</p>
          <p className="mt-1 text-sm text-[var(--color-text-muted)]">Pantau status petir dan cuaca stasiun secara langsung.</p>
        </div>
        <Link href="/" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-bold text-slate-950 transition hover:brightness-110">
          Buka Ringkasan
          <Icon name="arrow" className="h-4 w-4" />
        </Link>
      </section>
    </div>
  );
}
