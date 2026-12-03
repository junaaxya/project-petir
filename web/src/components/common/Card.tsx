import type { ReactNode } from "react";

interface CardProps {
  children: ReactNode;
  className?: string;
}

export function Card({ children, className = "" }: CardProps) {
  return (
    <div
      className={`rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)]/80 p-4 shadow-[0_1px_0_rgba(255,255,255,0.03)_inset] sm:p-5 ${className}`}
    >
      {children}
    </div>
  );
}
