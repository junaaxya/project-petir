"use client";

import Image from "next/image";
import type { LightningStatus } from "@contracts";
import type { NodeStatus } from "@/lib/types";
import { Icon } from "@/components/common/Icon";
import { formatRelativeFromIso } from "@/lib/realtime";

type Tone = "danger" | "caution" | "calm" | "muted";

interface Headline {
  tone: Tone;
  title: string;
  advice: string;
}

function headlineFor(nodeStatus: NodeStatus | undefined, lightning: LightningStatus | null | undefined, loading: boolean): Headline {
  if (loading) return { tone: "muted", title: "Memuat kondisi terkini…", advice: "Mengambil data terbaru dari stasiun." };
  if (nodeStatus === "offline") return { tone: "muted", title: "Stasiun sedang offline", advice: "Data realtime belum tersedia. Gunakan informasi resmi BMKG sebagai acuan." };
  if (lightning === "activity" || lightning === "saturated") {
    return { tone: "danger", title: "Petir terdeteksi di sekitar stasiun", advice: "Tunda melaut, menjauh dari tiang dan perairan terbuka, dan segera berlindung." };
  }
  if (lightning === "disturber" || lightning === "noise") {
    return { tone: "caution", title: "Ada gangguan sinyal di sensor", advice: "Belum tentu petir. Tetap perhatikan langit dan pembaruan berikutnya." };
  }
  if (lightning === "quiet") return { tone: "calm", title: "Tidak ada petir terdeteksi", advice: "Tetap pantau perubahan cuaca sebelum dan selama melaut." };
  return { tone: "muted", title: "Belum ada pengamatan petir yang valid", advice: "Status akan ditampilkan setelah sensor mengirim data yang valid." };
}

const TONE_STYLES: Record<Tone, { ring: string; chip: string; dot: string; label: string }> = {
  danger: { ring: "border-red-500/50 bg-red-950/60", chip: "bg-red-500 text-white", dot: "bg-red-400", label: "Waspada" },
  caution: { ring: "border-amber-400/40 bg-amber-950/40", chip: "bg-amber-400 text-slate-950", dot: "bg-amber-300", label: "Perhatian" },
  calm: { ring: "border-emerald-400/30 bg-emerald-950/40", chip: "bg-emerald-400 text-slate-950", dot: "bg-emerald-300", label: "Tenang" },
  muted: { ring: "border-white/10 bg-slate-900/50", chip: "bg-slate-500 text-white", dot: "bg-slate-300", label: "Info" },
};

interface StationHeroProps {
  siteName: string;
  nodeStatus: NodeStatus | undefined;
  lightningStatus: LightningStatus | null | undefined;
  updatedAt: string | null | undefined;
  loading: boolean;
}

export function StationHero({ siteName, nodeStatus, lightningStatus, updatedAt, loading }: StationHeroProps) {
  const headline = headlineFor(nodeStatus, lightningStatus, loading);
  const tone = TONE_STYLES[headline.tone];
  const location = siteName === "PetirDashboard" ? "Desa Nelayan, Sungailiat" : siteName;

  return (
    <section aria-labelledby="hero-title" className="relative isolate overflow-hidden rounded-[28px] border border-white/10">
      <Image src="/petir2/station-harbor.jpg" alt="" fill priority sizes="(max-width: 1280px) 100vw, 1280px" className="-z-10 object-cover object-[30%_40%]" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#061321] via-[#061321]/85 to-[#061321]/20" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-t from-[#061321] via-transparent to-transparent" />

      <div className="grid gap-8 p-5 sm:p-8 lg:p-10">
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--color-accent)]">
            <Icon name="wave" className="h-4 w-4" />
            {location}
          </div>
          <h1 id="hero-title" className="max-w-xl text-3xl font-extrabold leading-[1.1] tracking-tight text-white sm:text-5xl">
            Cek cuaca &amp; petir sebelum melaut.
          </h1>

          <div className={`max-w-xl rounded-2xl border p-4 backdrop-blur-md sm:p-5 ${tone.ring}`} role="status" aria-live="polite">
            <div className="flex items-start gap-4">
              <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${tone.chip} ${headline.tone === "danger" ? "animate-petir-flash" : ""}`}>
                <Icon name={headline.tone === "danger" ? "alert" : "bolt"} className="h-6 w-6" />
              </span>
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-white/70">
                  <span className={`h-2 w-2 rounded-full ${tone.dot}`} aria-hidden="true" />
                  {tone.label}
                </p>
                <p className="mt-1 text-lg font-bold text-white sm:text-xl">{headline.title}</p>
                <p className="mt-1 text-sm leading-6 text-white/75">{headline.advice}</p>
                {updatedAt ? <p className="mt-2 text-xs text-white/55">Diperbarui {formatRelativeFromIso(updatedAt)}</p> : null}
              </div>
            </div>
          </div>
        </div>

      </div>
    </section>
  );
}
