import { useMemo } from "react";
import type { DashboardSummary, Expense, TagSummary, TopMerchant } from "../types";
import type {
  DashboardCategory,
  DashboardPieDatum,
  EvolutionPoint,
  MonthlyLoadEntry,
  PaymentMethodsData,
} from "../components/dashboard/types";

const FALLBACK_COLORS = [
  "#3b82f6", // blue
  "#22c55e", // green
  "#eab308", // yellow
  "#f97316", // orange
  "#a855f7", // purple
  "#ef4444", // red
  "#06b6d4", // cyan
];

interface UseDashboardMetricsArgs {
  dashData: DashboardSummary | undefined;
  tagData: TagSummary[];
  month: string;
  monthlyLoad: MonthlyLoadEntry[];
  topMerchants: TopMerchant[];
  monthExpenses: Expense[];
  selectedCategory: string | null;
  daysFilter: number;
  showEmptyAccounts: boolean;
}

/** Derived chart, filter and KPI values for the dashboard. */
export function useDashboardMetrics({
  dashData,
  tagData,
  month,
  monthlyLoad,
  topMerchants,
  monthExpenses,
  selectedCategory,
  daysFilter,
  showEmptyAccounts,
}: UseDashboardMetricsArgs) {
  // All categories with spending; the legend below groups the tail as "Otros".
  const categoryCount = useMemo(
    () => (dashData?.by_category ?? []).filter((category) => category.total > 0).length,
    [dashData?.by_category],
  );
  const categories = useMemo<DashboardCategory[]>(() => {
    const allCats = [...(dashData?.by_category ?? [])]
      .filter((c) => c.total > 0)
      .sort((a, b) => b.total - a.total);

    if (allCats.length <= 6) return allCats;

    const top6 = allCats.slice(0, 6);
    const othersTotal = allCats.slice(6).reduce((sum, c) => sum + c.total, 0);

    if (othersTotal > 0) {
      const othersPreviousTotal = allCats
        .slice(6)
        .reduce((sum, c) => sum + (c.previous_total ?? 0), 0);
      return [
        ...top6,
        {
          category_name: "Otros",
          category_color: "#94a3b8",
          total: othersTotal,
          previous_total: othersPreviousTotal,
          category_id: null,
        },
      ];
    }
    return top6;
  }, [dashData?.by_category]);

  // Shared category → color map (consistent between pie chart and list)
  const categoryColorMap = useMemo(() => {
    const map = new Map<string, string>();
    const allCats = [...(dashData?.by_category ?? [])].sort((a, b) => b.total - a.total);
    allCats.forEach((c, i) => {
      map.set(c.category_name, c.category_color || FALLBACK_COLORS[i % FALLBACK_COLORS.length]);
    });
    return map;
  }, [dashData?.by_category]);

  // Filtered expenses by selected category and days range (frontend filtering)
  const filteredExpenses = useMemo(() => {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - daysFilter);
    cutoff.setHours(0, 0, 0, 0);

    const parseDDMMYYYY = (s: string) => {
      const [d, m, y] = s.split("-").map(Number);
      return new Date(y, m - 1, d);
    };

    let result = monthExpenses.filter((e) => {
      try {
        return parseDDMMYYYY(e.date) >= cutoff;
      } catch {
        return true;
      }
    });

    if (selectedCategory) {
      if (selectedCategory.startsWith("Otros")) {
        const bigCategoryNames = new Set(categories.map((c) => c.category_name));
        result = result.filter(
          (exp) => !exp.category_id || !bigCategoryNames.has(exp.category_name ?? ""),
        );
      } else {
        result = result.filter((exp) => exp.category_name === selectedCategory);
      }
    }

    return result;
  }, [monthExpenses, selectedCategory, categories, daysFilter]);

  // Pie chart data — group small slices into "Otros"
  const pieData = useMemo<DashboardPieDatum[]>(() => {
    const categories = dashData?.by_category ?? [];
    const total = categories.reduce((s, c) => s + Math.abs(c.total), 0);
    const big: typeof categories = [];
    const small: typeof categories = [];
    for (const c of categories) {
      if (c.total <= 0) continue;
      const pct = total > 0 ? (c.total / total) * 100 : 0;
      if (pct >= 3) big.push(c);
      else small.push(c);
    }
    const result = big.map((c) => ({
      name: c.category_name,
      color: c.category_color || categoryColorMap.get(c.category_name) || "#94a3b8",
      total: c.total,
    }));
    if (small.length > 0) {
      result.push({
        name: `Otros (${small.length})`,
        color: "#94a3b8",
        total: small.reduce((s, c) => s + c.total, 0),
      });
    }
    return result;
  }, [dashData?.by_category, categoryColorMap]);

  // KPI calculations. Never add ARS and USD: use the per-currency buckets and
  // show the secondary currency separately.
  const byCurrency = dashData?.by_currency ?? [];
  const spendingArs = byCurrency.find((c) => c.currency === "ARS");
  const spendingUsd = byCurrency.find((c) => c.currency === "USD");
  const displaySpending = spendingArs?.total ?? spendingUsd?.total ?? 0;
  const displayCurrency = spendingArs ? "ARS" : spendingUsd ? "USD" : "ARS";
  const currentMonthLoad =
    monthlyLoad.find((m) => m.month === month) ?? monthlyLoad.find((m) => m.is_current);
  const cuotasComprometidas = currentMonthLoad?.total ?? 0;
  const cuotasUsd = currentMonthLoad?.by_currency?.USD ?? 0;

  // MoM comparison stays inside one currency. If the user only has USD,
  // compare USD; otherwise compare ARS.
  const useMtd = dashData?.is_current_month === true;
  const comparison = spendingArs ?? spendingUsd;
  const prevMonthTotal = useMtd
    ? (comparison?.previous_mtd_total ?? comparison?.previous_total ?? 0)
    : (comparison?.previous_total ?? 0);
  const momVariation =
    prevMonthTotal > 0 ? ((displaySpending - prevMonthTotal) / prevMonthTotal) * 100 : 0;

  // Evolution uses the history the summary endpoint already returns. Internal
  // months without expenses become zero so the time axis stays continuous.
  const evolution = useMemo<EvolutionPoint[]>(() => {
    const history = dashData?.trend_data?.history ?? [];
    if (history.length === 0) return [];

    const sorted = [...history].sort((a, b) => a.month.localeCompare(b.month));
    const byMonth = new Map(sorted.map((item) => [item.month, item]));
    const [startYear, startMonth] = sorted[0].month.split("-").map(Number);
    const [endYear, endMonth] = sorted[sorted.length - 1].month.split("-").map(Number);
    const result: EvolutionPoint[] = [];

    let year = startYear;
    let monthNumber = startMonth;
    while (year < endYear || (year === endYear && monthNumber <= endMonth)) {
      const key = `${year}-${String(monthNumber).padStart(2, "0")}`;
      result.push(byMonth.get(key) ?? { month: key, total: 0, count: 0 });
      monthNumber += 1;
      if (monthNumber > 12) {
        monthNumber = 1;
        year += 1;
      }
    }
    return result;
  }, [dashData?.trend_data]);

  const evolutionAverage =
    evolution.length > 0
      ? evolution.reduce((sum, item) => sum + item.total, 0) / evolution.length
      : 0;

  const topMerchantMax = Math.max(0, ...topMerchants.map((merchant) => merchant.total_amount)) || 1;

  // Account donut: keep the current-month amount and the navigation behavior.
  const paymentMethods = useMemo<PaymentMethodsData>(() => {
    const withCurrent = tagData.map((tag) => {
      const monthEntry = tag.monthly?.find((entry) => entry.month === month);
      return { ...tag, current_amount: monthEntry?.total ?? 0 };
    });
    const sorted = [...withCurrent].sort((a, b) => {
      if (a.tag_id == null) return 1;
      if (b.tag_id == null) return -1;
      return b.current_amount - a.current_amount;
    });
    const visible = sorted.filter((tag) => tag.current_amount > 0);
    const displayed = showEmptyAccounts ? sorted : visible;
    return {
      displayed,
      total: displayed.reduce((sum, tag) => sum + tag.current_amount, 0),
    };
  }, [tagData, month, showEmptyAccounts]);

  const cuotasHref = `/expenses?installment=1&date_from=${month}-01&date_to=${month}-${String(
    new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate(),
  ).padStart(2, "0")}`;

  return {
    categoryCount,
    categories,
    categoryColorMap,
    filteredExpenses,
    pieData,
    displaySpending,
    displayCurrency,
    spendingArs,
    spendingUsd,
    currentMonthLoad,
    cuotasComprometidas,
    cuotasUsd,
    useMtd,
    momVariation,
    evolution,
    evolutionAverage,
    topMerchantMax,
    paymentMethods,
    cuotasHref,
  };
}
