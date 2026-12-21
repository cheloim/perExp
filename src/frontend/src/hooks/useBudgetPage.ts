import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  getBudgetEvents,
  getBudgetOverview,
  getBudgetSuggestions,
  getCategories,
} from "../api/client";
import type { BudgetEvent } from "../types";
import { flattenBudgetCategories, normalizeBudgetGroups } from "../components/budget/utils";
import { useDeleteBudgetEvent } from "./useDeleteBudgetEvent";
import { usePeriod } from "./usePeriod";

/** State and queries for the monthly budget page, kept out of the JSX orchestrator. */
export function useBudgetPage() {
  const { month: periodMonth, setMonth: setPeriodMonth } = usePeriod();
  const [showPlanEditor, setShowPlanEditor] = useState(false);
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [showSavings, setShowSavings] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showNewEvent, setShowNewEvent] = useState(false);
  const [linkingEvent, setLinkingEvent] = useState<BudgetEvent | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<BudgetEvent | null>(null);
  const [deleteEventConfirm, setDeleteEventConfirm] = useState<number | null>(null);

  const {
    data: overview,
    isLoading: loadingOverview,
    isError: overviewError,
    refetch: refetchOverview,
  } = useQuery({
    queryKey: ["budget-overview", periodMonth],
    queryFn: () => getBudgetOverview(periodMonth),
  });

  const {
    data: events = [],
    isLoading: loadingEvents,
    isError: eventsError,
    refetch: refetchEvents,
  } = useQuery({
    queryKey: ["budget-events"],
    queryFn: getBudgetEvents,
  });

  const { data: suggestionsData } = useQuery({
    queryKey: ["budget-suggestions", periodMonth],
    queryFn: () => getBudgetSuggestions(periodMonth),
  });

  const { data: categoriesCatalog = [] } = useQuery({
    queryKey: ["categories"],
    queryFn: getCategories,
  });

  const deleteEventMutation = useDeleteBudgetEvent();

  const groups = useMemo(() => normalizeBudgetGroups(overview?.groups), [overview?.groups]);
  const flatCategories = useMemo(
    () => flattenBudgetCategories(overview?.categories ?? []),
    [overview?.categories],
  );
  const selectedCategory =
    selectedCategoryId !== null
      ? (flatCategories.find((category) => category.category_id === selectedCategoryId) ?? null)
      : null;

  return {
    periodMonth,
    setPeriodMonth,
    showPlanEditor,
    setShowPlanEditor,
    showSavings,
    setShowSavings,
    showHelp,
    setShowHelp,
    showNewEvent,
    setShowNewEvent,
    linkingEvent,
    setLinkingEvent,
    selectedEvent,
    setSelectedEvent,
    deleteEventConfirm,
    setDeleteEventConfirm,
    overview,
    loadingOverview,
    overviewError,
    refetchOverview,
    events,
    loadingEvents,
    eventsError,
    refetchEvents,
    suggestionsData,
    categoriesCatalog,
    deleteEventMutation,
    groups,
    flatCategories,
    selectedCategory,
    setSelectedCategoryId,
  };
}
