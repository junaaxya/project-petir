export const DEFAULT_NODE_ID = "petir2-nelayan-01";

const NODE_LABELS: Record<string, string> = {
  [DEFAULT_NODE_ID]: "Desa Nelayan, Sungailiat",
};

export function nodeLabel(nodeId: string | null | undefined): string {
  if (!nodeId) return "—";
  return NODE_LABELS[nodeId] ?? nodeId;
}
