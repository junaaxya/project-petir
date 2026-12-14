import Image from "next/image";

const LOGOS = [
  { src: "/brand/partners/1.png", alt: "Kemdiktisaintek", width: 72, height: 18, className: "h-4 sm:h-[18px]" },
  { src: "/brand/partners/2.png", alt: "Mahasiswa Berdampak", width: 56, height: 22, className: "h-5 sm:h-[22px]" },
  { src: "/brand/partners/3.png", alt: "Logo mitra 3", width: 50, height: 52, className: "h-6 sm:h-7" },
  { src: "/brand/partners/4.png", alt: "Universitas Muhammadiyah Bangka Belitung", width: 50, height: 52, className: "h-6 sm:h-7" },
  { src: "/brand/partners/5.png", alt: "Kabupaten Bangka", width: 52, height: 62, className: "h-6 sm:h-7" },
  { src: "/brand/partners/6.png", alt: "Logo mitra 6", width: 51, height: 69, className: "h-6 sm:h-7" },
  { src: "/brand/partners/7.png", alt: "Logo mitra 7", width: 60, height: 57, className: "h-6 sm:h-7" },
] as const;

export function InstitutionLogos() {
  return (
    <div
      className="flex h-9 shrink-0 items-center gap-2 rounded-full bg-white px-3 shadow-sm ring-1 ring-black/5 sm:h-10 sm:gap-2.5 sm:px-4"
      aria-label="Logo institusi pendukung"
    >
      {LOGOS.map((logo) => (
        <Image
          key={logo.src}
          src={logo.src}
          alt={logo.alt}
          title={logo.alt}
          width={logo.width}
          height={logo.height}
          className={`w-auto object-contain ${logo.className}`}
        />
      ))}
    </div>
  );
}
