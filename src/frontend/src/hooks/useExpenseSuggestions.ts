import { useEffect, useMemo, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  approveAllSuggestions,
  approveSuggestion,
  discardAllSuggestions,
  getSuggestions,
  rejectSuggestion,
  type SuggestionItem,
} from "../api/client";
import { invalidateExpenseQueries } from "../utils/expenseQueries";
import { showToast } from "../utils/toast";

/**
 * Pending category suggestions for the expenses page: the banner query, the
 * deep-link scroll/cleanup from notifications, and the approve/reject actions.
 */
export function useExpenseSuggestions({
  searchParams,
  setSearchParams,
}: {
  searchParams: URLSearchParams;
  setSearchParams: (next: URLSearchParams, options?: { replace?: boolean }) => void;
}) {
  const queryClient = useQueryClient();

  const {
    data: suggestionsData = [],
    refetch: refetchSuggestions,
    isFetched: suggestionsFetched,
  } = useQuery({
    queryKey: ["suggestions"],
    queryFn: () => getSuggestions("pending"),
    staleTime: 30_000,
  });
  const showSuggestions = suggestionsData.length > 0;
  const suggestionsByExpenseId = useMemo(
    () => new Map(suggestionsData.map((s) => [s.expense_id, s])),
    [suggestionsData],
  );

  const suggestionsBannerRef = useRef<HTMLDivElement>(null);

  // "Ver sugerencias" from a notification lands here. Take the user to the
  // banner instead of dropping them at the top of an unfiltered table (#455).
  const wantsSuggestions = searchParams.get("category_suggestions") === "1";
  useEffect(() => {
    if (!wantsSuggestions || !suggestionsFetched) return;
    if (showSuggestions) {
      suggestionsBannerRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    } else {
      // The notification outlived its suggestions: say so instead of nothing.
      showToast("No hay sugerencias pendientes", "info", 5000, "bottom-center");
    }
    const next = new URLSearchParams(searchParams);
    next.delete("category_suggestions");
    setSearchParams(next, { replace: true });
  }, [wantsSuggestions, suggestionsFetched, showSuggestions, searchParams, setSearchParams]);

  const invalidate = () => invalidateExpenseQueries(queryClient);

  const handleApproveSuggestion = async (suggestion: SuggestionItem) => {
    await approveSuggestion(suggestion.id);
    invalidate();
    refetchSuggestions();
  };

  const handleRejectSuggestion = async (suggestion: SuggestionItem) => {
    await rejectSuggestion(suggestion.id);
    refetchSuggestions();
  };

  const approveAll = async () => {
    await approveAllSuggestions(0.7);
    invalidate();
    refetchSuggestions();
  };

  const discardAll = async () => {
    await discardAllSuggestions();
    refetchSuggestions();
  };

  return {
    suggestionCount: suggestionsData.length,
    showSuggestions,
    suggestionsByExpenseId,
    suggestionsBannerRef,
    handleApproveSuggestion,
    handleRejectSuggestion,
    approveAll,
    discardAll,
  };
}
