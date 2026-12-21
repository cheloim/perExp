import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  getDashboard,
  getTagSummary,
  getExpenses,
  getScheduledSummary,
  getMyGroup,
  getCategories,
  getTags,
  getCreditCardPasivos,
  getInstallmentsMonthlyLoad,
  getTopMerchants,
  getUncategorizedCount,
  getMe,
} from "../api/client";

/** Queries and progressive loading state for the monthly dashboard. */
export function useDashboardQueries(month: string) {
  // Performance: defer off-screen queries after initial render
  const [deferred, setDeferred] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setDeferred(true), 150);
    return () => clearTimeout(timer);
  }, []);

  const {
    data: dashData,
    isLoading: dashLoading,
    isError: dashError,
    refetch: refetchDash,
  } = useQuery({
    queryKey: ["dashboard", month],
    queryFn: () => getDashboard({ month }),
    placeholderData: (prev) => prev,
  });

  const { data: tagData = [] } = useQuery({
    queryKey: ["tag-summary", "cuenta"],
    queryFn: () => getTagSummary("cuenta"),
    staleTime: 60_000,
  });

  // Expenses for current month (reduced limit — category breakdown comes from dashData.by_category)
  const { data: monthExpenses = [] } = useQuery({
    queryKey: ["expenses-month", month],
    queryFn: () =>
      getExpenses({
        month,
        limit: 200,
      }),
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });

  // Categories + cuenta tags for quick-edit popover (Tier 3: deferred)
  const { data: categoriesList = [] } = useQuery({
    queryKey: ["categories"],
    queryFn: getCategories,
    staleTime: 300_000,
    enabled: deferred,
  });

  const { data: tagsList = [] } = useQuery({
    queryKey: ["tags"],
    queryFn: getTags,
    staleTime: 300_000,
    enabled: deferred,
  });

  // Scheduled expenses for current month (Tier 3: deferred)
  const { data: scheduledData } = useQuery({
    queryKey: ["scheduled-summary"],
    queryFn: () => getScheduledSummary(),
    staleTime: 60_000,
    enabled: deferred,
  });

  const { data: myGroup } = useQuery({
    queryKey: ["my-group"],
    queryFn: getMyGroup,
    staleTime: 300_000,
    enabled: deferred,
  });

  // Credit card pasivos (pending debt) (Tier 3: deferred)
  const { data: pasivosData } = useQuery({
    queryKey: ["credit-card-pasivos"],
    queryFn: getCreditCardPasivos,
    staleTime: 60_000,
    enabled: deferred,
  });

  // Installment monthly load (7 months) (Tier 3: deferred)
  const { data: monthlyLoad = [] } = useQuery({
    queryKey: ["installments-monthly-load"],
    queryFn: getInstallmentsMonthlyLoad,
    staleTime: 60_000,
    enabled: deferred,
  });

  // Top merchants for current month (Tier 3: deferred)
  const { data: topMerchants = [] } = useQuery({
    queryKey: ["top-merchants", month],
    queryFn: () => getTopMerchants({ month, limit: 5 }),
    staleTime: 60_000,
    enabled: deferred,
  });

  // Check for uncategorized expenses (triggers notification on login)
  const uncategorizedQuery = useQuery({
    queryKey: ["uncategorized-count"],
    queryFn: getUncategorizedCount,
    staleTime: 300_000,
  });
  const uncategorizedCount = uncategorizedQuery.data?.count ?? 0;

  // Get current user for MFA banner
  const { data: currentUser } = useQuery({
    queryKey: ["me"],
    queryFn: getMe,
    staleTime: 60_000,
  });

  return {
    dashData,
    dashLoading,
    dashError,
    refetchDash,
    tagData,
    monthExpenses,
    categoriesList,
    tagsList,
    scheduledData,
    myGroup,
    pasivosData,
    monthlyLoad,
    topMerchants,
    uncategorizedCount,
    currentUser,
  };
}
