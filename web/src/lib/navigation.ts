import type { IconName } from "@/components/common/Icon";

export interface NavLink {
  href: string;
  label: string;
  icon: IconName;
}

export const PUBLIC_NAV: NavLink[] = [
  { href: "/", label: "Ringkasan", icon: "home" },
  { href: "/weather", label: "Cuaca", icon: "cloud" },
  { href: "/lightning", label: "Petir", icon: "bolt" },
  { href: "/pengembang", label: "Pengembang", icon: "users" },
];

export const ADMIN_NAV: NavLink[] = [
  { href: "/admin", label: "Dashboard", icon: "grid" },
  { href: "/admin/power", label: "Daya", icon: "power" },
  { href: "/admin/health", label: "Kesehatan", icon: "heart" },
  { href: "/admin/quality", label: "Kualitas Data", icon: "check" },
  { href: "/admin/siren", label: "Peringatan", icon: "siren" },
];

export function isNavActive(pathname: string, href: string): boolean {
  if (href === "/" || href === "/admin") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}
