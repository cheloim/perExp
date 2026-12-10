import { useState, useMemo, useEffect, memo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import {
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Bar,
  ComposedChart,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";
import Sparkline from "../components/ui/Sparkline";
import ChartCard from "../components/ui/ChartCard";
import PageHeader from "../components/ui/PageHeader";
import SummaryBar from "../components/ui/SummaryBar";
import type { SummaryItem } from "../components/ui/SummaryBar";
import QueryState, { QueryErrorBanner } from "../components/ui/QueryState";
import { SkeletonCard } from "../components/ui/Skeleton";
import {
  getDashboard,
  getTagSummary,
  getExpenses,
  getScheduledSummary,
  getMyGroup,
  createExpense,
  updateExpense,
  getCategories,
  getTags,
  getCreditCardPasivos,
  getInstallmentsMonthlyLoad,
  getTopMerchants,
  getUncategorizedCount,
  getMe,
} from "../api/client";
import type { Expense, ExpenseCreate } from "../types";
import {
  formatMoney,
  formatMoneyTotals,
  percentCurrencyTooltipFormatter,
  toUpperCase,
  formatDateDMYSlash,
  MONTHS_ES_SHORT,
} from "../utils/format";
import { getCategoryIcon } from "../utils/categoryIcon";
import SymbolicIcon from "../components/SymbolicIcon";
import { ExpenseModal } from "../components/ExpenseModals";
import EmptyState from "../components/ui/EmptyState";
import QuickEditPopover from "../components/QuickEditPopover";
import PeriodNavigator from "../components/PeriodNavigator";
import { usePeriod } from "../hooks/usePeriod";
import { formatMonth } from "../utils/period";

const FALLBACK_COLORS = [
  "#3b82f6", // blue
  "#22c55e", // green
  "#eab308", // yellow
  "#f97316", // orange
  "#a855f7", // purple
  "#ef4444", // red
  "#06b6d4", // cyan
];

export const CardRow = memo(function CardRow({
  cardName,
  bank,
  total,
  cardType,
  holder,
  linkedAccountName,
}: {
  cardName: string;
  bank: string;
  total: number;
  cardType?: string;
  holder?: string;
  linkedAccountName?: string | null;
}) {
  const isAccount = !bank && !linkedAccountName;

  const renderIcon = () => {
    if (isAccount) {
      if (cardName.toLowerCase().includes("efectivo")) return "cash" as const;
      if (cardName.toLowerCase().includes("mercadopago") || cardName.toLowerCase().includes("mp"))
        return "smartphone" as const;
      return "bank" as const;
    }
    return "card" as const;
  };

  const getNetwork = (name: string): string => {
    const n = name.toLowerCase();
    if (n.includes("visa")) return "Visa";
    if (n.includes("mastercard") || n.includes("master card")) return "Mastercard";
    if (n.includes("amex") || n.includes("american express")) return "Amex";
    return name.split(" ")[0];
  };

  const network = getNetwork(cardName);
  const displayName = cardType === "debito" ? cardName : network;

  return (
    <div className="flex items-center justify-between py-2.5 px-1">
      <div className="flex items-center gap-3">
        <div
          className={`w-8 h-8 rounded-lg ${
            isAccount ? "bg-gnomeOrange5/10" : "bg-base-alt"
          } flex items-center justify-center text-xs`}
        >
          <SymbolicIcon name={renderIcon()} size={16} />
        </div>
        <div>
          <p className="text-sm font-medium text-primary leading-tight">
            {displayName}
            {bank ? ` | ${bank}` : ""}
          </p>
          {linkedAccountName && (
            <p className="text-xs text-[var(--color-success)] leading-tight">
              ↳ {linkedAccountName}
            </p>
          )}
          {holder && !linkedAccountName && (
            <p className="text-xs text-tertiary leading-tight">{holder}</p>
          )}
        </div>
      </div>
      <span className="text-sm font-semibold text-primary">{formatMoney(total, "ARS")}</span>
    </div>
  );
});

function DashboardSkeleton() {
  return (
    <div className="@container space-y-6 p-1" aria-label="Cargando Dashboard">
      <SkeletonCard lines={2} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <SkeletonCard key={index} lines={2} />
        ))}
      </div>
      <SkeletonCard lines={6} />
    </div>
  );
}

export default function Dashboard() {
  const { month, setMonth } = usePeriod();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Expense | null | undefined>(undefined);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [quickEdit, setQuickEdit] = useState<{
    expenseId: number;
    type: "category" | "cuenta";
    rect: DOMRect;
  } | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [daysFilter, setDaysFilter] = useState(7);
  // Issue #385: hide empty cuentas (zero this month) by default; toggle to show all
  const [showEmptyAccounts, setShowEmptyAccounts] = useState(false);
  // Performance: defer off-screen queries after initial render
  const [deferred, setDeferred] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setDeferred(true), 150);
    return () => clearTimeout(timer);
  }, []);
  const createMut = useMutation({
    mutationFn: (data: ExpenseCreate) => createExpense(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["card-summary"] });
      queryClient.invalidateQueries({ queryKey: ["tag-summary"] });
      queryClient.invalidateQueries({ queryKey: ["expenses-month"] });
      queryClient.invalidateQueries({ queryKey: ["installments"] });
      queryClient.invalidateQueries({ queryKey: ["installments-monthly-load"] });
      queryClient.invalidateQueries({ queryKey: ["scheduled-expenses"] });
    },
  });

  const handleSave = async (data: ExpenseCreate) => {
    setSaveError(null);
    await createMut.mutateAsync(data);
  };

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

  const invalidateDashboard = () => {
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    queryClient.invalidateQueries({ queryKey: ["card-summary"] });
    queryClient.invalidateQueries({ queryKey: ["tag-summary"] });
    queryClient.invalidateQueries({ queryKey: ["expenses-month"] });
    queryClient.invalidateQueries({ queryKey: ["uncategorized-count"] });
    queryClient.invalidateQueries({ queryKey: ["expenses-list"] });
  };

  const quickUpdateMut = useMutation({
    mutationFn: async ({
      id,
      field,
      value,
    }: {
      id: number;
      field: "category_id" | "cuenta";
      value: number | null;
    }) => {
      if (field === "category_id") {
        return updateExpense(id, { category_id: value });
      }
      const exp = monthExpenses.find((e) => e.id === id);
      const keepTagIds = (exp?.tags ?? [])
        .filter((t) => t.group_name !== "cuenta")
        .map((t) => t.id);
      const newTagIds = value != null ? [...keepTagIds, value] : keepTagIds;
      return updateExpense(id, { tag_ids: newTagIds });
    },
    onMutate: async ({ id, field, value }) => {
      await queryClient.cancelQueries({ queryKey: ["expenses-month", month] });
      const queryKey = ["expenses-month", month];
      const previous = queryClient.getQueryData<Expense[]>(queryKey);
      queryClient.setQueryData<Expense[]>(queryKey, (old) =>
        (old ?? []).map((e) => {
          if (e.id !== id) return e;
          if (field === "category_id") {
            const cat = categoriesList.find((c) => c.id === value);
            return {
              ...e,
              category_id: value,
              category_name: cat?.name ?? null,
              category_color: cat?.color ?? null,
            };
          }
          const keepTags = (e.tags ?? []).filter((t) => t.group_name !== "cuenta");
          const newTag = value != null ? tagsList.find((t) => t.id === value) : undefined;
          return { ...e, tags: newTag ? [...keepTags, newTag] : keepTags };
        }),
      );
      return { previous, queryKey };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(ctx.queryKey, ctx.previous);
      setSaveError("Error al actualizar");
    },
    onSettled: () => {
      invalidateDashboard();
      setQuickEdit(null);
    },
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

  // All categories with spending; the legend below groups the tail as "Otros".
  const categoryCount = useMemo(
    () => (dashData?.by_category ?? []).filter((category) => category.total > 0).length,
    [dashData?.by_category],
  );
  const categories = useMemo(() => {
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

  const handleCategorySelect = (name: string) => {
    setSelectedCategory(selectedCategory === name ? null : name);
  };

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
  const pieData = useMemo(() => {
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
  const evolution = useMemo(() => {
    const history = dashData?.trend_data?.history ?? [];
    if (history.length === 0) return [];

    const sorted = [...history].sort((a, b) => a.month.localeCompare(b.month));
    const byMonth = new Map(sorted.map((item) => [item.month, item]));
    const [startYear, startMonth] = sorted[0].month.split("-").map(Number);
    const [endYear, endMonth] = sorted[sorted.length - 1].month.split("-").map(Number);
    const result: { month: string; total: number; count: number }[] = [];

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
  const paymentMethods = useMemo(() => {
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

  const summaryItems: SummaryItem[] = [
    {
      label: "Total gastado",
      value: formatMoney(displaySpending, displayCurrency),
      meta: (
        <>
          {dashData?.total_expenses ?? 0} transacciones
          {spendingArs && spendingUsd ? ` · ${formatMoney(spendingUsd.total, "USD")}` : ""}
        </>
      ),
      href: `/expenses?month=${month}`,
    },
    {
      label: "Deuda tarjetas",
      value: formatMoneyTotals(pasivosData?.pasivos ?? []),
      meta: `${pasivosData?.count ?? 0} cuotas pendientes`,
      href: `/expenses?card_type=credito&month=${month}`,
      tone: "danger",
    },
    {
      label: "Cuotas este mes",
      value: formatMoney(cuotasComprometidas, "ARS"),
      meta: `${currentMonthLoad?.count ?? 0} cuotas${
        cuotasUsd > 0 ? ` · incl. ${formatMoney(cuotasUsd, "USD")}` : ""
      }`,
      href: cuotasHref,
    },
    {
      label: useMtd ? "vs mismo día mes ant." : "vs mes anterior",
      value: `${momVariation > 0 ? "↑" : momVariation < 0 ? "↓" : "→"} ${Math.abs(
        momVariation,
      ).toLocaleString("es-AR", {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      })}%`,
      meta: `${
        momVariation > 0 ? "Gastaste más" : momVariation < 0 ? "Gastaste menos" : "Sin cambio"
      }${useMtd && dashData?.mtd_cutoff_day != null ? ` · al día ${dashData.mtd_cutoff_day}` : ""}`,
      tone: momVariation > 0 ? "danger" : momVariation < 0 ? "success" : "default",
    },
  ];

  if (!dashData && (dashLoading || dashError)) {
    return (
      <QueryState
        isLoading={dashLoading}
        isError={dashError}
        hasData={false}
        onRetry={refetchDash}
        skeleton={<DashboardSkeleton />}
        errorMessage="No pudimos cargar el Dashboard."
      >
        <div />
      </QueryState>
    );
  }

  return (
    <div className="@container space-y-8">
      {dashError && (
        <QueryErrorBanner
          message="No pudimos actualizar el Dashboard. Mostramos los últimos datos disponibles."
          onRetry={refetchDash}
        />
      )}

      <PageHeader
        title="Dashboard"
        subtitle={`${formatMonth(month)} · Resumen de tus finanzas`}
        badge={
          (myGroup && myGroup.members.length > 1) || uncategorizedCount > 0 ? (
            <span className="flex flex-wrap items-center gap-1.5">
              {myGroup && myGroup.members.length > 1 && (
                <span className="rounded-full bg-[var(--color-primary)]/10 px-2 py-0.5 text-xs font-medium text-[var(--color-primary-strong)]">
                  Grupo familiar
                </span>
              )}
              {uncategorizedCount > 0 && (
                <Link
                  to={`/expenses?uncategorized=1&month=${month}`}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--color-warning)]/40 bg-[var(--color-warning)]/10 px-2 py-0.5 text-xs font-medium text-[var(--color-warning-text)] transition-colors hover:bg-[var(--color-warning)]/20"
                >
                  <SymbolicIcon name="warning" size={12} />
                  {uncategorizedCount} sin categoría
                </Link>
              )}
            </span>
          ) : undefined
        }
        actions={
          <>
            <PeriodNavigator
              month={month}
              onChange={setMonth}
              className="min-h-11 w-full justify-between [&>button]:h-11 [&>button]:w-11 md:min-h-0 md:w-auto md:justify-center md:[&>button]:h-7 md:[&>button]:w-7"
            />
            <button
              onClick={() => setEditing(null)}
              className="gnome-btn-primary-round w-full gap-2 text-sm md:w-auto"
            >
              <span className="text-base leading-none">+</span>
              <span>Nuevo gasto</span>
            </button>
          </>
        }
      />

      {/* MFA recommendation banner */}
      {currentUser && !currentUser.mfa_enabled && currentUser.provider !== "google" && (
        <button
          onClick={() => window.dispatchEvent(new CustomEvent("open-user-panel"))}
          className="w-full flex items-center gap-3 p-4 rounded-lg bg-[var(--gnome-red-1)] border border-[var(--gnome-red-3)] hover:bg-[var(--gnome-red-2)] transition-colors cursor-pointer text-left"
        >
          <span className="text-2xl">🔒</span>
          <div className="flex-1">
            <p className="text-sm font-semibold text-[var(--gnome-red-5)]">
              Activá la autenticación de dos factores (MFA)
            </p>
            <p className="text-xs text-[var(--gnome-red-4)] mt-1">
              Tu cuenta no tiene MFA activado. Hacé clic aquí para configurarlo y proteger tu
              cuenta.
            </p>
          </div>
          <span className="text-[var(--gnome-red-4)]">→</span>
        </button>
      )}

      {/* One KPI strip: the four numbers share a single surface. */}
      <SummaryBar ariaLabel="Resumen del mes" items={summaryItems} />

      {/* The four analytical cards share the 6/6 grid, one column on mobile. */}
      <div className="grid grid-cols-1 gap-6 @[900px]:grid-cols-2">
        {/* Evolution */}
        <ChartCard
          title="Evolución del gasto"
          subtitle={
            evolution.length > 0
              ? `${formatMonth(evolution[0].month)} – ${formatMonth(
                  evolution[evolution.length - 1].month,
                )} · ARS`
              : "Últimos meses · ARS"
          }
          legend={
            evolution.length > 0 ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 rounded-full bg-[var(--color-primary)]/45"
                  />
                  Gasto mensual
                </span>
                {evolution.some((item) => item.month === month) && (
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className="h-2.5 w-2.5 rounded-full bg-[var(--color-primary)]"
                    />
                    Mes seleccionado
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="h-px w-4 bg-[var(--text-tertiary)]" />
                  Promedio {formatMoney(evolutionAverage, "ARS")}
                </span>
              </div>
            ) : undefined
          }
        >
          {evolution.length === 0 ? (
            <EmptyState
              icon="chart-bar"
              title="Sin evolución"
              description="Los gastos de los últimos meses aparecerán aquí"
            />
          ) : (
            <>
              <ResponsiveContainer
                width="100%"
                height={200}
                role="img"
                aria-label="Evolución del gasto mensual. La tabla siguiente contiene los mismos datos."
              >
                <ComposedChart data={evolution} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <XAxis
                    dataKey="month"
                    tick={{ fontSize: 12, fill: "var(--chart-text)" }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(value) => {
                      const [, monthNumber] = String(value).split("-");
                      return MONTHS_ES_SHORT[parseInt(monthNumber) - 1] || String(value);
                    }}
                  />
                  <YAxis
                    tickFormatter={(value) =>
                      new Intl.NumberFormat("es-AR", { notation: "compact" }).format(Number(value))
                    }
                    tick={{ fontSize: 12, fill: "var(--chart-text)" }}
                    axisLine={false}
                    tickLine={false}
                    width={46}
                  />
                  <ReferenceLine
                    y={evolutionAverage}
                    stroke="var(--text-tertiary)"
                    strokeDasharray="4 4"
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--chart-tooltip-bg)",
                      borderColor: "var(--chart-tooltip-border)",
                      color: "var(--chart-tooltip-text)",
                      borderRadius: 10,
                      fontSize: 12,
                      padding: "8px 12px",
                      boxShadow: "var(--shadow-md)",
                    }}
                    formatter={(value) => [formatMoney(Number(value ?? 0), "ARS"), "Gasto"]}
                    labelFormatter={(label) => formatMonth(String(label))}
                  />
                  <Bar dataKey="total" radius={[4, 4, 0, 0]}>
                    {evolution.map((entry) => (
                      <Cell
                        key={entry.month}
                        fill="var(--color-primary)"
                        opacity={entry.month === month ? 1 : 0.45}
                      />
                    ))}
                  </Bar>
                </ComposedChart>
              </ResponsiveContainer>
              <table className="sr-only">
                <caption className="sr-only">Evolución del gasto mensual</caption>
                <thead>
                  <tr>
                    <th scope="col">Mes</th>
                    <th scope="col">Gasto</th>
                  </tr>
                </thead>
                <tbody>
                  {evolution.map((item) => (
                    <tr key={item.month}>
                      <td>{formatMonth(item.month)}</td>
                      <td>{formatMoney(item.total, "ARS")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </ChartCard>

        {/* Categories */}
        <ChartCard
          title="Gastos por categoría"
          subtitle={`${formatMonth(month)} · ${categoryCount} ${
            categoryCount === 1 ? "categoría" : "categorías"
          }`}
          className="@container"
          actions={
            <div className="flex flex-wrap items-center justify-end gap-2">
              {selectedCategory && (
                <button
                  type="button"
                  onClick={() => setSelectedCategory(null)}
                  className="rounded-full bg-[var(--color-primary)]/10 px-2 py-0.5 text-xs text-[var(--color-primary-strong)] transition-colors hover:bg-[var(--color-primary)]/20"
                >
                  {selectedCategory} ✕
                </button>
              )}
              <Link
                to={`/cat-dashboard?month=${month}`}
                className="text-xs font-medium text-[var(--color-primary-strong)] hover:underline"
              >
                Ver detalle →
              </Link>
            </div>
          }
          footer={<span>La selección filtra las transacciones del mes.</span>}
        >
          {categories.length === 0 ? (
            <EmptyState
              icon="chart-bar"
              title="Sin datos"
              description="Los gastos por categoría aparecerán aquí"
            />
          ) : (
            <div className="flex min-h-0 flex-col items-center gap-4 pt-1 @[460px]:flex-row">
              <ResponsiveContainer
                width="100%"
                height={220}
                className="max-w-[220px] flex-none"
                role="img"
                aria-label="Gastos por categoría. La tabla siguiente contiene los mismos datos."
              >
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="total"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius="79%"
                    innerRadius="37%"
                    paddingAngle={1}
                    onClick={(entry) => handleCategorySelect(String(entry.name ?? ""))}
                    style={{ cursor: "pointer" }}
                  >
                    {pieData.map((entry, index) => (
                      <Cell
                        key={index}
                        fill={entry.color}
                        opacity={selectedCategory && selectedCategory !== entry.name ? 0.3 : 1}
                        stroke={selectedCategory === entry.name ? "var(--color-primary)" : "none"}
                        strokeWidth={2}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--chart-tooltip-bg)",
                      borderColor: "var(--chart-tooltip-border)",
                      color: "var(--chart-tooltip-text)",
                      borderRadius: 10,
                      fontSize: 12,
                      padding: "8px 12px",
                      boxShadow: "var(--shadow-md)",
                    }}
                    formatter={percentCurrencyTooltipFormatter(
                      pieData.reduce((sum, item) => sum + item.total, 0),
                    )}
                  />
                </PieChart>
              </ResponsiveContainer>

              <table className="sr-only">
                <caption className="sr-only">Gastos por categoría</caption>
                <thead>
                  <tr>
                    <th scope="col">Categoría</th>
                    <th scope="col">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {categories.map((category) => (
                    <tr key={category.category_name}>
                      <td>{category.category_name}</td>
                      <td>{formatMoney(category.total, "ARS")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Enriched legend: selection keeps filtering the transactions. */}
              <div className="min-h-0 w-full min-w-0 flex-1 space-y-1.5 overflow-y-auto pb-2">
                {categories.map((category, index) => {
                  const color =
                    category.category_color ||
                    categoryColorMap.get(category.category_name) ||
                    "#94a3b8";
                  const isSelected = selectedCategory === category.category_name;
                  const previousTotal = category.previous_total ?? 0;
                  const variation =
                    previousTotal > 0
                      ? ((category.total - previousTotal) / previousTotal) * 100
                      : 0;
                  return (
                    <button
                      key={index}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => handleCategorySelect(category.category_name)}
                      title={category.category_name}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-all ${
                        isSelected
                          ? "bg-[var(--color-primary)]/10 ring-1 ring-[var(--color-primary)]"
                          : selectedCategory
                            ? "opacity-40 hover:opacity-70"
                            : "hover:bg-[var(--color-base-alt)]"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 flex-shrink-0 rounded-full"
                        style={{ backgroundColor: color }}
                      />
                      <span className="flex-1 truncate text-xs font-medium text-[var(--text-primary)]">
                        {category.category_name}
                      </span>
                      {previousTotal > 0 && (
                        <span className="whitespace-nowrap text-xs text-[var(--text-tertiary)]">
                          {variation > 0 ? "↑" : variation < 0 ? "↓" : "→"}
                          {Math.abs(variation).toFixed(0)}%
                        </span>
                      )}
                      <span className="whitespace-nowrap text-sm text-[var(--text-tertiary)]">
                        {formatMoney(category.total, "ARS")}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </ChartCard>

        {/* Payment methods */}
        <ChartCard
          title="Medios de pago"
          subtitle={`Origen del gasto · ${formatMonth(month)}`}
          className="@container"
          actions={
            <div className="flex flex-wrap items-center justify-end gap-3">
              <label
                className="flex max-md:min-h-11 cursor-pointer select-none items-center gap-1.5 text-xs text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
                title="Mostrar cuentas sin gastos este mes"
              >
                <input
                  type="checkbox"
                  checked={showEmptyAccounts}
                  onChange={(event) => setShowEmptyAccounts(event.target.checked)}
                  className="h-3.5 w-3.5 cursor-pointer accent-[var(--color-primary)]"
                />
                Vacías
              </label>
              <Link
                to={`/expenses?month=${month}`}
                className="text-xs font-medium text-[var(--color-primary-strong)] hover:underline"
              >
                Ver detalle →
              </Link>
            </div>
          }
          footer={
            paymentMethods.displayed.length > 0
              ? `${paymentMethods.displayed.length} ${
                  paymentMethods.displayed.length === 1 ? "medio" : "medios"
                }`
              : undefined
          }
        >
          {tagData.length === 0 ? (
            <EmptyState
              icon="tag"
              title="Sin tags"
              description="Asigná tags a tus gastos para ver el resumen"
            />
          ) : paymentMethods.displayed.length === 0 ? (
            <EmptyState
              icon="tag"
              title="Sin gastos este mes"
              description="Los gastos por cuenta aparecerán aquí"
            />
          ) : (
            <div className="flex flex-col items-center gap-4 @[460px]:flex-row">
              <ResponsiveContainer
                width="100%"
                height={220}
                className="max-w-[220px] flex-none"
                role="img"
                aria-label="Gastos por cuenta. La tabla siguiente contiene los mismos datos."
              >
                <PieChart>
                  <Pie
                    data={paymentMethods.displayed.map((tag) => ({
                      name: tag.tag_name,
                      value: tag.current_amount,
                      color: tag.tag_color,
                      tag_id: tag.tag_id,
                    }))}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius="37%"
                    outerRadius="79%"
                    paddingAngle={1}
                    onClick={(entry) => {
                      // v3 no longer types custom fields on the sector;
                      // the original datum is exposed as `payload`.
                      const tagId = (entry.payload as { tag_id?: number | null } | undefined)
                        ?.tag_id;
                      if (tagId != null) {
                        navigate(`/expenses?cuenta_id=${tagId}&month=${month}`);
                      } else {
                        navigate(`/expenses?sin_cuenta=1&month=${month}`);
                      }
                    }}
                    style={{ cursor: "pointer" }}
                  >
                    {paymentMethods.displayed.map((tag, index) => (
                      <Cell key={index} fill={tag.tag_color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--chart-tooltip-bg)",
                      borderColor: "var(--chart-tooltip-border)",
                      color: "var(--chart-tooltip-text)",
                      borderRadius: 10,
                      fontSize: 12,
                      padding: "8px 12px",
                      boxShadow: "var(--shadow-md)",
                    }}
                    formatter={percentCurrencyTooltipFormatter(paymentMethods.total)}
                  />
                </PieChart>
              </ResponsiveContainer>

              <table className="sr-only">
                <caption className="sr-only">Gastos por cuenta</caption>
                <thead>
                  <tr>
                    <th scope="col">Cuenta</th>
                    <th scope="col">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {paymentMethods.displayed.map((tag, index) => (
                    <tr key={`${tag.tag_id ?? "none"}-${index}`}>
                      <td>{tag.tag_name}</td>
                      <td>{formatMoney(tag.current_amount, "ARS")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="w-full min-w-0 flex-1 space-y-1.5 overflow-y-auto">
                {paymentMethods.displayed.map((tag, index) => {
                  const isNull = tag.tag_id == null;
                  return (
                    <button
                      key={index}
                      type="button"
                      onClick={() => {
                        if (tag.tag_id != null) {
                          navigate(`/expenses?cuenta_id=${tag.tag_id}&month=${month}`);
                        } else {
                          navigate(`/expenses?sin_cuenta=1&month=${month}`);
                        }
                      }}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--color-base-alt)] ${
                        isNull ? "opacity-60" : ""
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 flex-shrink-0 rounded-full"
                        style={{ backgroundColor: tag.tag_color }}
                      />
                      <span className="flex-1 truncate text-xs font-medium text-[var(--text-primary)]">
                        {tag.tag_name}
                      </span>
                      <span className="whitespace-nowrap text-sm text-[var(--text-tertiary)]">
                        {tag.current_amount > 0 ? formatMoney(tag.current_amount, "ARS") : "—"}
                      </span>
                      {tag.monthly && tag.monthly.length > 1 && (
                        <Sparkline
                          data={tag.monthly.map((entry) => entry.total)}
                          width={50}
                          height={12}
                          color={tag.tag_color}
                          label={`Tendencia de ${tag.tag_name}: de ${formatMoney(
                            tag.monthly[0].total,
                          )} a ${formatMoney(tag.monthly[tag.monthly.length - 1].total, "ARS")}`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </ChartCard>

        {/* Top merchants */}
        <ChartCard
          title="Top comercios"
          subtitle={`Por monto · ${formatMonth(month)}`}
          footer={topMerchants.length > 0 ? `${topMerchants.length} comercios` : undefined}
        >
          {topMerchants.length === 0 ? (
            <EmptyState
              icon="bank"
              title="Sin datos"
              description="Los comercios con más gasto aparecerán aquí"
            />
          ) : (
            <ul className="space-y-2.5">
              {topMerchants.map((merchant, index) => {
                const width =
                  topMerchantMax > 0 ? (merchant.total_amount / topMerchantMax) * 100 : 0;
                return (
                  <li key={index}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 flex-shrink-0 rounded-full"
                          style={{ backgroundColor: merchant.category_color || "#94a3b8" }}
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                            {toUpperCase(merchant.description)}
                          </p>
                          {merchant.category_name && (
                            <p className="truncate text-xs text-[var(--text-tertiary)]">
                              {merchant.category_name}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-shrink-0 items-center gap-2">
                        <span className="text-xs text-[var(--text-tertiary)]">
                          {merchant.count}x
                        </span>
                        <span className="text-sm font-semibold text-[var(--text-primary)]">
                          {formatMoney(merchant.total_amount, merchant.currency)}
                        </span>
                      </div>
                    </div>
                    <div
                      aria-hidden="true"
                      className="ml-4 mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--color-base-alt)]"
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${width}%`,
                          backgroundColor: merchant.category_color || "#94a3b8",
                        }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </ChartCard>
      </div>

      {/* Transactions: a list, not a ChartCard, so it stays full-width below. */}
      <section
        className="card flex h-[440px] flex-col"
        aria-labelledby="dashboard-transactions-title"
      >
        <header className="flex flex-shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] px-4 py-3 lg:px-5">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h2
              id="dashboard-transactions-title"
              className="text-[15px] font-semibold text-[var(--text-primary)]"
            >
              Transacciones
              {selectedCategory && (
                <span className="ml-2 text-xs font-normal text-[var(--text-secondary)]">
                  ({selectedCategory})
                </span>
              )}
            </h2>
            <div className="flex items-center gap-1">
              {[3, 5, 7, 10].map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setDaysFilter(days)}
                  aria-pressed={daysFilter === days}
                  className={`rounded px-1.5 py-0.5 text-xs transition-colors ${
                    daysFilter === days
                      ? "bg-[var(--color-primary)]/15 font-medium text-[var(--color-primary-strong)]"
                      : "text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]"
                  }`}
                >
                  {days}d
                </button>
              ))}
            </div>
          </div>
          <Link
            to={`/expenses?month=${month}`}
            className="text-xs font-medium text-[var(--color-primary-strong)] hover:underline"
          >
            Ver todos →
          </Link>
        </header>
        {filteredExpenses.length === 0 ? (
          <EmptyState
            icon="cash"
            title={
              selectedCategory ? `Sin gastos en ${selectedCategory}` : "Sin transacciones este mes"
            }
            description={
              selectedCategory
                ? "Probá seleccionando otra categoría"
                : "Tus gastos del mes aparecerán aquí"
            }
            action={{
              label: "Ver todos los gastos",
              onClick: () => navigate(`/expenses?month=${month}`),
            }}
          />
        ) : (
          <div className="min-h-0 flex-1 divide-y divide-[var(--border-color)] overflow-y-auto">
            {filteredExpenses.map((expense) => (
              <div
                key={expense.id}
                className="flex items-center justify-between px-4 py-2.5 transition-colors hover:bg-[var(--color-base-alt)] lg:px-5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-sm"
                    style={{
                      backgroundColor: (expense.category_color || "#3584e4") + "20",
                    }}
                  >
                    {getCategoryIcon(expense.category_name) ? (
                      <SymbolicIcon name={getCategoryIcon(expense.category_name)!} size={14} />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: expense.category_color || "#3584e4" }}
                      />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                      {toUpperCase(expense.description)}
                    </p>
                    <p className="flex flex-wrap items-center gap-1 text-xs text-[var(--text-tertiary)]">
                      <span>{formatDateDMYSlash(expense.date)}</span>
                      <span>·</span>
                      {expense.category_name ? (
                        <button
                          type="button"
                          onClick={(event) => {
                            const rect = event.currentTarget.getBoundingClientRect();
                            setSaveError(null);
                            setQuickEdit({
                              expenseId: expense.id,
                              type: "category",
                              rect,
                            });
                          }}
                          className="rounded transition hover:text-[var(--text-primary)] hover:underline"
                          title="Cambiar categoría"
                        >
                          {expense.category_name}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={(event) => {
                            const rect = event.currentTarget.getBoundingClientRect();
                            setSaveError(null);
                            setQuickEdit({
                              expenseId: expense.id,
                              type: "category",
                              rect,
                            });
                          }}
                          className="font-medium text-[var(--color-warning,#e5a50a)] transition hover:underline"
                          title="Asignar categoría"
                        >
                          Sin categoría
                        </button>
                      )}
                      {expense.card ? (
                        <>
                          <span>·</span>
                          <span className="max-w-[90px] truncate">{expense.card}</span>
                        </>
                      ) : null}
                      {(() => {
                        const cuentaTag = expense.tags?.find((tag) => tag.group_name === "cuenta");
                        if (!cuentaTag) return null;
                        return (
                          <>
                            <span>·</span>
                            <button
                              type="button"
                              onClick={(event) => {
                                const rect = event.currentTarget.getBoundingClientRect();
                                setSaveError(null);
                                setQuickEdit({
                                  expenseId: expense.id,
                                  type: "cuenta",
                                  rect,
                                });
                              }}
                              className="max-w-[90px] truncate rounded transition hover:text-[var(--text-primary)] hover:underline"
                              title="Cambiar cuenta"
                            >
                              {cuentaTag.name}
                            </button>
                          </>
                        );
                      })()}
                    </p>
                  </div>
                </div>
                <span
                  className={`ml-2 flex-shrink-0 text-sm font-semibold ${
                    expense.amount < 0
                      ? "text-[var(--color-success-text)]"
                      : "text-[var(--text-primary)]"
                  }`}
                >
                  {formatMoney(expense.amount, expense.currency)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Sections that do not fit the four-card mock: scheduled + installment load. */}
      <div className="grid grid-cols-1 gap-6 @[900px]:grid-cols-2">
        <section className="card flex flex-col" aria-labelledby="dashboard-scheduled-title">
          <header className="px-4 pt-4 lg:px-5 lg:pt-5">
            <h2
              id="dashboard-scheduled-title"
              className="text-[15px] font-semibold text-[var(--text-primary)]"
            >
              Gastos programados
            </h2>
          </header>
          <div className="px-4 pb-4 pt-3 lg:px-5">
            {!scheduledData ||
            (scheduledData.installments.length === 0 && scheduledData.manual.length === 0) ? (
              <EmptyState
                icon="installments"
                title="Sin gastos programados"
                description="Los vencimientos del mes aparecerán aquí"
              />
            ) : (
              <div className="max-h-[340px] space-y-2 overflow-y-auto pr-1">
                {scheduledData.installments.map((installment) => (
                  <div
                    key={`inst-${installment.id}`}
                    className="flex items-start justify-between rounded px-1 py-2 transition-colors hover:bg-[var(--color-base-alt)]"
                  >
                    <div className="flex items-center gap-2">
                      <span aria-hidden="true" className="text-base">
                        📦
                      </span>
                      <div>
                        <p className="text-sm font-medium text-[var(--text-primary)]">
                          {toUpperCase(installment.description)}
                        </p>
                        <p className="text-xs text-[var(--text-tertiary)]">
                          {formatDateDMYSlash(installment.scheduled_date)} ·{" "}
                          {installment.installment_number}/{installment.installment_total}
                        </p>
                      </div>
                    </div>
                    <span className="text-sm font-semibold text-[var(--text-primary)]">
                      {formatMoney(installment.amount, installment.currency)}
                    </span>
                  </div>
                ))}
                {scheduledData.manual.map((manual) => (
                  <div
                    key={`man-${manual.id}`}
                    className="flex items-start justify-between rounded px-1 py-2 transition-colors hover:bg-[var(--color-base-alt)]"
                  >
                    <div className="flex items-center gap-2">
                      <span aria-hidden="true" className="text-base">
                        📅
                      </span>
                      <div>
                        <p className="text-sm font-medium text-[var(--text-primary)]">
                          {toUpperCase(manual.description)}
                        </p>
                        <p className="text-xs text-[var(--text-tertiary)]">
                          {formatDateDMYSlash(manual.scheduled_date)}
                        </p>
                      </div>
                    </div>
                    <span className="text-sm font-semibold text-[var(--text-primary)]">
                      {formatMoney(manual.amount, manual.currency)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <ChartCard
          title="Carga de cuotas"
          subtitle="Próximos meses · ARS"
          legend={
            monthlyLoad.length > 0 ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 rounded-full bg-[var(--text-tertiary)]/40"
                  />
                  Pasados
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 rounded-full bg-[var(--color-primary)]"
                  />
                  Mes actual
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 rounded-full bg-[var(--color-primary)]/55"
                  />
                  Próximos
                </span>
              </div>
            ) : undefined
          }
          footer={
            currentMonthLoad ? (
              <span>Cuotas de tarjetas por mes de vencimiento.</span>
            ) : (
              <span>Sin cuotas comprometidas en el período.</span>
            )
          }
        >
          {monthlyLoad.length === 0 ? (
            <EmptyState
              icon="folder"
              title="Sin cuotas"
              description="Las cuotas comprometidas aparecerán aquí"
            />
          ) : (
            <>
              <ResponsiveContainer
                width="100%"
                height={180}
                role="img"
                aria-label="Carga de cuotas mensual. La tabla siguiente contiene los mismos datos."
              >
                <ComposedChart data={monthlyLoad} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <XAxis
                    dataKey="month"
                    tick={{ fontSize: 12, fill: "var(--chart-text)" }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(value) => {
                      const [, monthNumber] = String(value).split("-");
                      return MONTHS_ES_SHORT[parseInt(monthNumber) - 1] || String(value);
                    }}
                  />
                  <YAxis
                    tickFormatter={(value) =>
                      new Intl.NumberFormat("es-AR", { notation: "compact" }).format(Number(value))
                    }
                    tick={{ fontSize: 12, fill: "var(--chart-text)" }}
                    axisLine={false}
                    tickLine={false}
                    width={46}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--chart-tooltip-bg)",
                      borderColor: "var(--chart-tooltip-border)",
                      color: "var(--chart-tooltip-text)",
                      borderRadius: 10,
                      fontSize: 12,
                      padding: "8px 12px",
                      boxShadow: "var(--shadow-md)",
                    }}
                    formatter={(value) => [formatMoney(Number(value ?? 0), "ARS"), "Cuotas"]}
                    labelFormatter={(label) => formatMonth(String(label))}
                  />
                  <Bar dataKey="total" radius={[4, 4, 0, 0]}>
                    {monthlyLoad.map((entry) => (
                      <Cell
                        key={entry.month}
                        fill={entry.is_past ? "var(--text-tertiary)" : "var(--color-primary)"}
                        opacity={entry.is_past ? 0.4 : entry.is_current ? 1 : 0.55}
                      />
                    ))}
                  </Bar>
                </ComposedChart>
              </ResponsiveContainer>
              <table className="sr-only">
                <caption className="sr-only">Carga de cuotas mensual</caption>
                <thead>
                  <tr>
                    <th scope="col">Mes</th>
                    <th scope="col">Cuotas</th>
                  </tr>
                </thead>
                <tbody>
                  {monthlyLoad.map((entry) => (
                    <tr key={entry.month}>
                      <td>{formatMonth(entry.month)}</td>
                      <td>{formatMoney(entry.total, "ARS")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </ChartCard>
      </div>

      {editing !== undefined && (
        <ExpenseModal
          initial={editing}
          onClose={() => {
            setEditing(undefined);
            setSaveError(null);
          }}
          onSave={handleSave}
          saveError={saveError}
          isSaving={createMut.isPending}
        />
      )}

      {saveError && editing === undefined && !quickEdit && (
        <div className="fixed bottom-4 left-1/2 z-[9998] flex -translate-x-1/2 items-center gap-2 rounded-lg border border-[var(--red-3,#e01b24)]/40 bg-[var(--color-surface)] px-4 py-2 text-sm text-[var(--text-primary)] shadow-lg">
          <span>{saveError}</span>
          <button
            type="button"
            onClick={() => setSaveError(null)}
            className="text-[var(--text-tertiary)] transition hover:text-[var(--text-primary)]"
            aria-label="Cerrar error"
          >
            ✕
          </button>
        </div>
      )}

      {quickEdit && (
        <QuickEditPopover
          triggerRect={quickEdit.rect}
          onClose={() => setQuickEdit(null)}
          value={
            quickEdit.type === "category"
              ? String(
                  monthExpenses.find((expense) => expense.id === quickEdit.expenseId)
                    ?.category_id ?? "",
                )
              : String(
                  monthExpenses
                    .find((expense) => expense.id === quickEdit.expenseId)
                    ?.tags?.find((tag) => tag.group_name === "cuenta")?.id ?? "",
                )
          }
          searchPlaceholder={
            quickEdit.type === "category" ? "Buscar categoría..." : "Buscar cuenta..."
          }
          clearLabel={quickEdit.type === "category" ? "Sin categoría" : "Sin cuenta"}
          options={
            quickEdit.type === "category"
              ? categoriesList.map((category) => ({
                  value: String(category.id),
                  label: category.name,
                  color: category.color,
                }))
              : tagsList
                  .filter((tag) => tag.group_name === "cuenta")
                  .map((tag) => ({ value: String(tag.id), label: tag.name, color: tag.color }))
          }
          onSelect={(value) => {
            const id = quickEdit.expenseId;
            if (quickEdit.type === "category") {
              quickUpdateMut.mutate({
                id,
                field: "category_id",
                value: value === "__clear__" ? null : parseInt(value),
              });
            } else {
              quickUpdateMut.mutate({
                id,
                field: "cuenta",
                value: value === "__clear__" ? null : parseInt(value),
              });
            }
          }}
        />
      )}
    </div>
  );
}
