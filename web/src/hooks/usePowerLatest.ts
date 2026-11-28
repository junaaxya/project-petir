"use client";

import { useQuery } from "@tanstack/react-query";
import { getPowerLatest, shouldRetryApiRequest } from "@/lib/api";

export function usePowerLatest(node?: string) {
  return useQuery({
    queryKey: ["power", "latest", node ?? null],
    queryFn: () => getPowerLatest(node),
    refetchInterval: 10_000,
    staleTime: 8_000,
    retry: shouldRetryApiRequest,
  });
}
