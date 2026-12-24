import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getCashBalances, getInvestments, getManualCashBalances, getSettings } from "../api/client";

export function useInvestmentsData() {
  const queryClient = useQueryClient();

  const { data: settings = {} } = useQuery({
    queryKey: ["settings"],
    queryFn: getSettings,
    staleTime: 60_000,
  });
  const { data: cashBalances } = useQuery({
    queryKey: ["cash-balances"],
    queryFn: getCashBalances,
    staleTime: 15 * 60_000,
  });
  useQuery({
    queryKey: ["manual-cash-balances"],
    queryFn: getManualCashBalances,
    staleTime: 0,
  });

  const invalidate = useCallback(
    () => queryClient.invalidateQueries({ queryKey: ["investments"] }),
    [queryClient],
  );

  const invalidateSettings = useCallback(
    () => queryClient.invalidateQueries({ queryKey: ["settings"] }),
    [queryClient],
  );

  const {
    data: investments = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["investments"],
    queryFn: () => getInvestments(),
  });

  return {
    investments,
    isLoading,
    isError,
    refetch,
    settings,
    cashBalances,
    invalidate,
    invalidateSettings,
  };
}
