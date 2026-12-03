"use client";

import { DEFAULT_NODE_ID } from "@/lib/station";

interface NodeSelectProps {
  value: string;
  onChange: (node: string) => void;
  nodes?: string[];
}

export function NodeSelect({ value, onChange, nodes = [DEFAULT_NODE_ID] }: NodeSelectProps) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2">
      <label htmlFor="node-select" className="text-xs font-medium text-[var(--color-text-muted)]">
        Lokasi sensor
      </label>
      <select
        id="node-select"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-md border border-[var(--color-border)] bg-[var(--color-bg)] px-2 py-1 text-sm text-[var(--color-text)] focus:outline-none focus:ring-1 focus:ring-blue-500"
      >
        {nodes.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
    </div>
  );
}
