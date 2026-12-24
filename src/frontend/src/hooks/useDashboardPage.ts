import { useState } from "react";
import { usePeriod } from "./usePeriod";
import { useDashboardQueries } from "./useDashboardQueries";
import { useDashboardActions } from "./useDashboardActions";
import { useDashboardMetrics } from "./useDashboardMetrics";

/** State, queries and derived data for the monthly dashboard page. */
export function useDashboardPage() {
  const { month, setMonth } = usePeriod();
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [daysFilter, setDaysFilter] = useState(7);
  // Issue #385: hide empty cuentas (zero this month) by default; toggle to show all
  const [showEmptyAccounts, setShowEmptyAccounts] = useState(false);

  const queries = useDashboardQueries(month);
  const actions = useDashboardActions({
    month,
    monthExpenses: queries.monthExpenses,
    categoriesList: queries.categoriesList,
    tagsList: queries.tagsList,
  });
  const metrics = useDashboardMetrics({
    dashData: queries.dashData,
    tagData: queries.tagData,
    month,
    monthlyLoad: queries.monthlyLoad,
    topMerchants: queries.topMerchants,
    monthExpenses: queries.monthExpenses,
    selectedCategory,
    daysFilter,
    showEmptyAccounts,
  });

  const handleCategorySelect = (name: string) => {
    setSelectedCategory(selectedCategory === name ? null : name);
  };

  return {
    month,
    setMonth,
    selectedCategory,
    setSelectedCategory,
    handleCategorySelect,
    daysFilter,
    setDaysFilter,
    showEmptyAccounts,
    setShowEmptyAccounts,
    ...queries,
    ...actions,
    ...metrics,
  };
}
