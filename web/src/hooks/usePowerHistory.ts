"use client";

import { useQuery } from "@tanstack/react-query";
import { getPowerHistory, getPowerSummary, shouldRetryApiRequest, type PowerHistoryParams } from "@/lib/api";

export function usePowerHistory(params: PowerHistoryParams) {
  return useQuery({
    queryKey: ["power", "history", params],
    queryFn: () => getPowerHistory(params),
    refetchInterval: 60_000,
    staleTime: 50_000,
    retry: shouldRetryApiRequest,
  });
}

export function usePowerSummary(params: Omit<PowerHistoryParams, "interval">) {
  return useQuery({
    queryKey: ["power", "summary", params],
    queryFn: () => getPowerSummary(params),
    refetchInterval: 60_000,
    staleTime: 50_000,
    retry: shouldRetryApiRequest,
  });
}
