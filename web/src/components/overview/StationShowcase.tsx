import Image from "next/image";
import { Icon, type IconName } from "@/components/common/Icon";

const FEATURES: { icon: IconName; title: string; body: string }[] = [
  { icon: "cloud", title: "Sensor cuaca", body: "Suhu, kelembapan, tekanan, cahaya, hujan, dan angin." },
  { icon: "bolt", title: "Deteksi petir", body: "Mendeteksi sambaran beserta perkiraan jaraknya." },
  { icon: "siren", title: "Sirine peringatan", body: "Lampu dan sirine di tiang sebagai tanda bahaya." },
  { icon: "power", title: "Panel surya", body: "Sumber daya mandiri di lokasi pemasangan." },
];

export function StationShowcase() {
  return (
    <section aria-labelledby="station-title" className="relative isolate overflow-hidden rounded-[28px] border border-white/10 bg-[var(--color-surface)]/60">
      <div className="relative h-72 sm:h-96 lg:absolute lg:inset-0 lg:-z-10 lg:h-auto">
      <Image
        src="/petir2/station-field.jpg"
        alt="Stasiun PETIR terpasang di lapangan: panel surya, sensor cuaca, dan sirine di atas tiang"
        fill
        sizes="(max-width: 1280px) 100vw, 1280px"
        className="object-cover object-[50%_48%] lg:object-[50%_50%]"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-[#061321] via-transparent to-transparent lg:bg-gradient-to-r lg:from-[#061321]/20 lg:via-[#061321]/75 lg:to-[#061321]" />
      </div>

      <div className="flex flex-col p-5 sm:p-8 lg:min-h-[520px] lg:ml-auto lg:max-w-xl lg:justify-center lg:p-10">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--color-accent)]">Stasiun di lapangan</p>
        <h2 id="station-title" className="mt-3 text-2xl font-extrabold leading-tight tracking-tight text-white sm:text-3xl">
          Satu tiang, pemantauan lengkap untuk nelayan.
        </h2>
        <p className="mt-3 text-sm leading-6 text-white/75">
          Data dari stasiun ini diperbarui setiap menit dan ditampilkan langsung di halaman ini.
        </p>
        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          {FEATURES.map((feature) => (
            <li key={feature.title} className="flex gap-3 rounded-2xl border border-white/10 bg-white/5 p-3 backdrop-blur-md">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-sea/15 text-[var(--color-sea)]">
                <Icon name={feature.icon} className="h-[18px] w-[18px]" />
              </span>
              <span>
                <span className="block text-sm font-semibold text-white">{feature.title}</span>
                <span className="block text-xs leading-5 text-white/65">{feature.body}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
