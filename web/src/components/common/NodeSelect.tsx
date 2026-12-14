"use client";

import { DEFAULT_NODE_ID, nodeLabel } from "@/lib/station";

interface NodeSelectProps {
  value: string;
  onChange: (node: string) => void;
  nodes?: string[];
}

export function NodeSelect({ value, onChange, nodes = [DEFAULT_NODE_ID] }: NodeSelectProps) {
  return (
    <div className="flex w-full items-center gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1.5 sm:w-auto">
      <label htmlFor="node-select" className="shrink-0 text-xs font-medium text-[var(--color-text-muted)]">
        Lokasi sensor
      </label>
      <select
        id="node-select"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-9 min-w-0 flex-1 rounded-lg border [color-scheme:dark] border-[var(--color-border)] bg-[var(--color-bg)] px-2 py-1 text-sm text-[var(--color-text)] focus:outline-none focus:ring-1 focus:ring-sea"
      >
        {nodes.map((n) => (
          <option key={n} value={n}>
            {nodeLabel(n)}
          </option>
        ))}
      </select>
    </div>
  );
}
