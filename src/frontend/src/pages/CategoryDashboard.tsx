import { useState, useMemo, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { getDashboard, getCategoryTrend, getTopMerchants, getMyGroup } from "../api/client";
import { currencyTooltipFormatter, formatMoney, MonthSelector, toUpperCase } from "../utils/format";
import { formatMonth } from "../utils/period";
import { getCategoryIcon } from "../utils/categoryIcon";
import type { CategorySummary } from "../types";
import CategoryBars from "../components/CategoryBars";
import type { CategoryBarItem } from "../components/CategoryBars";
import SymbolicIcon from "../components/SymbolicIcon";
import ChartCard from "../components/ui/ChartCard";
import EmptyState from "../components/ui/EmptyState";
import FilterChip from "../components/ui/FilterChip";
import PageHeader from "../components/ui/PageHeader";
import QueryState, { QueryErrorBanner } from "../components/ui/QueryState";
import Skeleton from "../components/ui/Skeleton";
import SummaryBar from "../components/ui/SummaryBar";
import type { SummaryItem } from "../components/ui/SummaryBar";

const MONTH_NAMES = [
  "Ene",
  "Feb",
  "Mar",
  "Abr",
  "May",
  "Jun",
  "Jul",
  "Ago",
  "Sep",
  "Oct",
  "Nov",
  "Dic",
];
const UNCATEGORIZED = "Sin categoría";

interface TrendRow {
  month: string;
  [key: string]: number | string;
}

interface CategoryNode {
  key: string;
  name: string;
  color: string;
  total: number;
  count: number;
  previousTotal: number;
  categoryIds: number[];
  names: string[];
  isUncategorized: boolean;
  children: CategoryNode[];
}

function compactNumber(value: number): string {
  return new Intl.NumberFormat("es-AR", { notation: "compact" }).format(value);
}

function formatPercent(pct: number): string {
  return Math.abs(pct).toLocaleString("es-AR", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

function variationLabel(pct: number | null): string {
  if (pct == null) return "—";
  return `${pct > 0 ? "↑" : pct < 0 ? "↓" : "→"} ${formatPercent(pct)}%`;
}

export default function CategoryDashboard() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  // `/expenses` links here with the month it is looking at; keep that context
  // instead of always resetting to the current month.
  const linkedMonth = searchParams.get("month");
  const [month, setMonth] = useState(
    linkedMonth && /^\d{4}-\d{2}$/.test(linkedMonth) ? linkedMonth : currentMonth,
  );
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [trendMonths, setTrendMonths] = useState(6);
  const [merchantTab, setMerchantTab] = useState<"amount" | "count">("amount");
  const [personFilter, setPersonFilter] = useState<string | null>(null);
  const { data: group } = useQuery({
    queryKey: ["my-group"],
    queryFn: getMyGroup,
    staleTime: 300_000,
  });
  const members =
    group?.members?.map((member: { user_id: number; full_name: string }) => ({
      id: member.user_id,
      name: member.full_name,
    })) ?? [];

  const trendRangeLabel = useMemo(() => {
    const [year, monthNumber] = month.split("-").map(Number);
    const end = new Date(year, monthNumber - 1, 1);
    const start = new Date(year, monthNumber - 1 - (trendMonths - 1), 1);
    const fmt = (date: Date) =>
      `${MONTH_NAMES[date.getMonth()]} ${String(date.getFullYear()).slice(2)}`;
    return `${fmt(start)} – ${fmt(end)}`;
  }, [month, trendMonths]);

  const {
    data: summary,
    isLoading,
    isError: summaryError,
    refetch: refetchSummary,
  } = useQuery({
    queryKey: ["dashboard", "cat-dash", month, personFilter],
    queryFn: () => getDashboard({ month, person: personFilter ?? undefined }),
    placeholderData: (prev) => prev,
  });

  const {
    data: trendData,
    isLoading: trendLoading,
    isError: trendError,
    refetch: refetchTrend,
  } = useQuery({
    queryKey: ["category-trend", month, trendMonths, personFilter],
    queryFn: () => getCategoryTrend(trendMonths, month, personFilter ?? undefined),
    staleTime: 60_000,
  });

  const {
    data: merchantsData,
    isLoading: merchantsLoading,
    isError: merchantsError,
    refetch: refetchMerchants,
  } = useQuery({
    queryKey: ["top-merchants", month, personFilter],
    queryFn: () => getTopMerchants({ month, limit: 20, person: personFilter ?? undefined }),
    staleTime: 60_000,
  });

  const merchantsRaw = useMemo(() => merchantsData ?? [], [merchantsData]);

  const categories = useMemo(() => summary?.by_category ?? [], [summary]);
  const grandTotal = useMemo(
    () => categories.reduce((sum, item) => sum + item.total, 0),
    [categories],
  );
  const visibleCategoryCount = useMemo(
    () => categories.filter((category) => category.total > 0).length,
    [categories],
  );

  // Issue #393: current month compares against the previous month cut at the
  // same day (MTD); closed months use the full previous month.
  const useMtd = summary?.is_current_month === true;
  const pickPrev = useCallback(
    (category: { previous_total?: number; previous_mtd_total?: number }) =>
      useMtd
        ? (category.previous_mtd_total ?? category.previous_total ?? 0)
        : (category.previous_total ?? 0),
    [useMtd],
  );

  /**
   * The approved Categories B list is top-level: child categories roll up into
   * their parent, and a parent with direct expenses keeps those in the same
   * row. This preserves the group drill-down the treemap used to provide.
   */
  const categoryNodes = useMemo<CategoryNode[]>(() => {
    const relevant = categories.filter((category) => category.total > 0);
    const childrenByParent = new Map<string, CategorySummary[]>();
    const topLevel = new Map<string, CategorySummary>();

    for (const category of relevant) {
      if (category.parent_name) {
        const children = childrenByParent.get(category.parent_name) ?? [];
        children.push(category);
        childrenByParent.set(category.parent_name, children);
      } else {
        topLevel.set(category.category_name, category);
      }
    }

    const makeLeaf = (category: CategorySummary): CategoryNode => ({
      key:
        category.category_id != null
          ? `cat:${category.category_id}`
          : `cat:${category.category_name}`,
      name: category.category_name,
      color: category.category_color || "#94a3b8",
      total: category.total,
      count: category.count,
      previousTotal: pickPrev(category),
      categoryIds: category.category_id != null ? [category.category_id] : [],
      names: [category.category_name],
      isUncategorized: category.category_id == null,
      children: [],
    });

    const result: CategoryNode[] = [];

    for (const [parentName, children] of childrenByParent) {
      const direct = topLevel.get(parentName);
      // A group with a single child and no direct expenses is visually
      // identical to that child; show the child once instead of nesting it.
      if (children.length === 1 && !direct) {
        result.push(makeLeaf(children[0]));
        continue;
      }
      const all = direct ? [...children, direct] : children;
      const sortedChildren = [...children].sort((a, b) => b.total - a.total);
      result.push({
        key: `group:${parentName}`,
        name: parentName,
        color:
          direct?.category_color ||
          children[0]?.parent_color ||
          children[0]?.category_color ||
          "#6b7280",
        total: all.reduce((sum, category) => sum + category.total, 0),
        count: all.reduce((sum, category) => sum + category.count, 0),
        previousTotal: all.reduce((sum, category) => sum + pickPrev(category), 0),
        categoryIds: all
          .map((category) => category.category_id)
          .filter((id): id is number => id != null),
        names: all.map((category) => category.category_name),
        isUncategorized: false,
        children: sortedChildren.map(makeLeaf),
      });
    }

    for (const category of relevant) {
      if (!category.parent_name && !childrenByParent.has(category.category_name)) {
        result.push(makeLeaf(category));
      }
    }

    return result.sort((a, b) => b.total - a.total);
  }, [categories, pickPrev]);

  const visibleNodes = useMemo(
    () => categoryNodes.flatMap((node) => [node, ...node.children]),
    [categoryNodes],
  );

  const selectedNode = useMemo(
    () => visibleNodes.find((node) => node.key === selectedKey) ?? categoryNodes[0] ?? null,
    [visibleNodes, categoryNodes, selectedKey],
  );

  const totalAmount = summary?.total_amount ?? 0;
  const totalCount = summary?.total_expenses ?? 0;
  const average = totalCount > 0 ? totalAmount / totalCount : 0;
  const largest = categoryNodes[0] ?? null;
  const largestShare = largest && grandTotal > 0 ? (largest.total / grandTotal) * 100 : 0;

  const previousTotal = useMemo(
    () => categories.reduce((sum, category) => sum + pickPrev(category), 0),
    [categories, pickPrev],
  );
  const pctChange =
    previousTotal > 0 ? ((totalAmount - previousTotal) / previousTotal) * 100 : null;

  const summaryItems: SummaryItem[] = [
    {
      label: "Total del mes",
      value: formatMoney(totalAmount, "ARS"),
      meta: `${totalCount} movimientos`,
    },
    {
      label: "Promedio",
      value: formatMoney(average, "ARS"),
      meta: "por movimiento",
    },
    {
      label: "Mayor categoría",
      value: largest?.name ?? "—",
      meta: largest
        ? `${largestShare.toLocaleString("es-AR", {
            minimumFractionDigits: 1,
            maximumFractionDigits: 1,
          })}% · ${largest.count} movimientos`
        : "Sin categorías",
    },
    {
      label: "Variación",
      value: variationLabel(pctChange),
      meta:
        pctChange == null
          ? "Sin mes anterior para comparar"
          : useMtd
            ? "vs mismo día mes ant."
            : "vs mes anterior",
      tone: pctChange == null || pctChange === 0 ? "default" : pctChange > 0 ? "danger" : "success",
    },
  ];

  const displayTotal = selectedNode?.total ?? 0;
  const displayCount = selectedNode?.count ?? 0;
  const selectedShare =
    selectedNode && grandTotal > 0 ? (selectedNode.total / grandTotal) * 100 : 0;
  const selectedPctChange =
    selectedNode && selectedNode.previousTotal > 0
      ? ((selectedNode.total - selectedNode.previousTotal) / selectedNode.previousTotal) * 100
      : null;

  const visibleCategories = trendData?.categories ?? [];

  const selectedTrend = useMemo(() => {
    if (!selectedNode || !trendData) return [];
    return (trendData.rows as TrendRow[]).map((row) => ({
      month: String(row.month),
      total: selectedNode.names.reduce((sum, name) => sum + (Number(row[name]) || 0), 0),
    }));
  }, [selectedNode, trendData]);

  const filteredMerchants = useMemo(() => {
    if (!selectedNode) return merchantsRaw;
    if (selectedNode.isUncategorized) {
      return merchantsRaw.filter(
        (merchant) => merchant.category_name === null || merchant.category_name === UNCATEGORIZED,
      );
    }
    return merchantsRaw.filter((merchant) =>
      selectedNode.names.includes(merchant.category_name ?? ""),
    );
  }, [merchantsRaw, selectedNode]);

  const sortedMerchants = useMemo(
    () =>
      [...filteredMerchants]
        .sort((a, b) =>
          merchantTab === "amount" ? b.total_amount - a.total_amount : b.count - a.count,
        )
        .slice(0, 10),
    [filteredMerchants, merchantTab],
  );

  const maxMerchantVal = useMemo(
    () =>
      sortedMerchants.length > 0
        ? Math.max(
            ...sortedMerchants.map((merchant) =>
              merchantTab === "amount" ? merchant.total_amount : merchant.count,
            ),
          )
        : 1,
    [sortedMerchants, merchantTab],
  );

  const handleCategorySelect = (key: string) => {
    setSelectedKey(key);
  };

  const goToExpenses = () => {
    if (!selectedNode) {
      navigate(`/expenses?month=${month}`);
      return;
    }
    if (selectedNode.isUncategorized) {
      navigate(`/expenses?uncategorized=1&month=${month}`);
      return;
    }
    if (selectedNode.categoryIds.length === 1) {
      navigate(`/expenses?category_id=${selectedNode.categoryIds[0]}&month=${month}`);
      return;
    }
    if (selectedNode.categoryIds.length > 1) {
      navigate(`/expenses?category_ids=${selectedNode.categoryIds.join(",")}&month=${month}`);
      return;
    }
    navigate(`/expenses?month=${month}`);
  };

  const barItems: CategoryBarItem[] = categoryNodes.flatMap((node) => [
    {
      key: node.key,
      name: node.name,
      color: node.color,
      total: node.total,
      share: grandTotal > 0 ? node.total / grandTotal : 0,
      depth: 0 as const,
      selected: selectedNode?.key === node.key,
      onSelect: () => handleCategorySelect(node.key),
    },
    ...node.children.map((child) => ({
      key: child.key,
      name: child.name,
      color: child.color,
      total: child.total,
      share: grandTotal > 0 ? child.total / grandTotal : 0,
      depth: 1 as const,
      selected: selectedNode?.key === child.key,
      onSelect: () => handleCategorySelect(child.key),
    })),
  ]);

  return (
    <div className="@container space-y-8">
      <PageHeader
        title="Análisis por categoría"
        subtitle={
          summary
            ? `${formatMonth(month)} · ${summary.total_expenses} movimientos · ${visibleCategoryCount} categorías`
            : formatMonth(month)
        }
        actions={
          <div className="flex w-full justify-start md:w-auto md:justify-end [&_button]:min-h-11 [&_button]:min-w-11 md:[&_button]:min-h-8 md:[&_button]:min-w-8">
            <MonthSelector
              value={month}
              onChange={(value) => {
                setMonth(value);
                setSelectedKey(null);
                setPersonFilter(null);
              }}
            />
          </div>
        }
      />

      {summary === undefined ? (
        <div
          aria-busy="true"
          className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--border-color)] lg:grid-cols-4"
        >
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="min-w-0 bg-[var(--color-surface)] p-3.5 lg:p-4">
              <Skeleton className="h-3 w-24" variant="text" />
              <Skeleton className="mt-2 h-5 w-28" variant="text" />
              <Skeleton className="mt-2 h-3 w-20" variant="text" />
            </div>
          ))}
        </div>
      ) : (
        <SummaryBar ariaLabel="Resumen de categorías" items={summaryItems} />
      )}

      {members.length > 1 && (
        <div
          role="group"
          aria-label="Filtrar por persona"
          className="flex flex-wrap items-center gap-2 px-1"
        >
          <span className="text-xs text-[var(--text-secondary)]">Persona:</span>
          {members.map((member) => (
            <FilterChip
              key={member.id}
              selected={personFilter === member.name}
              onClick={() => {
                setPersonFilter(personFilter === member.name ? null : member.name);
                setSelectedKey(null);
              }}
            >
              {member.name}
            </FilterChip>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 @[900px]:grid-cols-2">
        <ChartCard
          title="Categorías por gasto"
          subtitle={`${formatMonth(month)} · ordenado por monto`}
          footer={
            summary ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>Barras relativas a la categoría con mayor gasto.</span>
                <span>
                  {visibleCategoryCount} categorías · {summary.total_expenses} movimientos
                </span>
              </div>
            ) : undefined
          }
        >
          <QueryState
            isLoading={isLoading}
            isError={summaryError}
            hasData={summary !== undefined}
            onRetry={refetchSummary}
            errorMessage={
              summary
                ? "No pudimos actualizar las categorías."
                : "No pudimos cargar las categorías."
            }
            skeleton={
              <div className="space-y-2" aria-busy="true">
                {Array.from({ length: 6 }).map((_, index) => (
                  <div key={index} className="space-y-2 px-1 py-1.5">
                    <div className="flex items-center gap-3">
                      <Skeleton className="h-2.5 w-2.5" variant="circle" />
                      <Skeleton className="h-3 flex-1" variant="text" />
                      <Skeleton className="h-3 w-16" variant="text" />
                      <Skeleton className="h-3 w-20" variant="text" />
                    </div>
                    <Skeleton className="ml-6 h-1.5 w-full" />
                  </div>
                ))}
              </div>
            }
          >
            {categoryNodes.length === 0 ? (
              <EmptyState
                icon="chart-bar"
                title="Sin gastos categorizados"
                description="No hay gastos para el mes seleccionado."
              />
            ) : (
              <div className="max-h-[32rem] overflow-y-auto pr-1">
                <CategoryBars
                  items={barItems}
                  ariaLabel="Categorías por gasto, seleccioná una para ver el detalle"
                />
              </div>
            )}

            <table className="sr-only">
              <caption className="sr-only">Gastos por categoría</caption>
              <thead>
                <tr>
                  <th scope="col">Categoría</th>
                  <th scope="col">Total</th>
                </tr>
              </thead>
              <tbody>
                {categories
                  .filter((category) => category.total > 0)
                  .map((category) => (
                    <tr key={`${category.parent_name ?? ""}-${category.category_name}`}>
                      <td>{category.category_name}</td>
                      <td>{formatMoney(category.total, "ARS")}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </QueryState>
        </ChartCard>

        <ChartCard
          title={selectedNode?.name ?? "Detalle de categoría"}
          subtitle={
            selectedNode
              ? `${formatMonth(month)} · ${selectedShare.toLocaleString("es-AR", {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 1,
                })}% del total`
              : "Elegí una categoría de la lista"
          }
          footer={
            selectedNode ? (
              <button
                type="button"
                onClick={goToExpenses}
                className="gnome-btn-primary-round w-full text-sm"
              >
                Ver gastos
              </button>
            ) : undefined
          }
        >
          {summary === undefined ? (
            <div className="space-y-4" aria-busy="true">
              <div className="grid grid-cols-2 gap-4">
                {Array.from({ length: 2 }).map((_, index) => (
                  <div key={index}>
                    <Skeleton className="h-3 w-20" variant="text" />
                    <Skeleton className="mt-2 h-6 w-28" variant="text" />
                  </div>
                ))}
              </div>
              <Skeleton className="h-3 w-40" variant="text" />
              <Skeleton className="h-[180px] w-full" />
              <Skeleton className="h-3 w-32" variant="text" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : !selectedNode ? (
            <EmptyState
              icon="chart-bar"
              title="Sin detalle"
              description="La lista de categorías no está disponible."
            />
          ) : (
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-tertiary)]">
                    Gastado
                  </span>
                  <strong className="mt-1 block text-xl font-bold tabular-nums text-[var(--text-primary)]">
                    {formatMoney(displayTotal, "ARS")}
                  </strong>
                </div>
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-tertiary)]">
                    Movimientos
                  </span>
                  <strong className="mt-1 block text-xl font-bold tabular-nums text-[var(--text-primary)]">
                    {displayCount}
                  </strong>
                </div>
              </div>

              <p className="text-xs text-[var(--text-secondary)]">
                {selectedPctChange != null ? (
                  <span
                    className={
                      selectedPctChange > 0
                        ? "font-semibold text-[var(--color-danger-text)]"
                        : selectedPctChange < 0
                          ? "font-semibold text-[var(--color-success-text)]"
                          : "font-semibold text-[var(--text-tertiary)]"
                    }
                  >
                    {selectedPctChange > 0 ? "↑" : selectedPctChange < 0 ? "↓" : "→"}{" "}
                    {formatPercent(selectedPctChange)}%
                  </span>
                ) : displayTotal > 0 ? (
                  <span className="font-semibold text-[var(--text-primary)]">Nuevo este mes</span>
                ) : null}
                {selectedPctChange != null && (
                  <span> {useMtd ? "vs mismo día mes ant." : "vs mes anterior"}</span>
                )}
              </p>

              <section aria-labelledby="category-detail-trend">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3
                      id="category-detail-trend"
                      className="text-sm font-semibold text-[var(--text-primary)]"
                    >
                      Tendencia
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--text-tertiary)]">{trendRangeLabel}</p>
                  </div>
                  <div
                    role="group"
                    aria-label="Rango de meses"
                    className="flex items-center gap-1 [&_button]:min-h-11 md:[&_button]:min-h-8"
                  >
                    {[3, 6, 12].map((months) => (
                      <FilterChip
                        key={months}
                        size="sm"
                        selected={trendMonths === months}
                        onClick={() => setTrendMonths(months)}
                      >
                        <span aria-hidden="true">{months}m</span>
                        <span className="sr-only">{months} meses</span>
                      </FilterChip>
                    ))}
                  </div>
                </div>

                <div className="mt-3">
                  {trendLoading && trendData === undefined ? (
                    <div className="space-y-3" aria-busy="true">
                      <Skeleton className="h-4 w-full" />
                      <Skeleton className="h-[180px] w-full" />
                    </div>
                  ) : trendError && trendData === undefined ? (
                    <div
                      role="alert"
                      className="rounded-lg border border-[var(--color-danger)]/30 bg-[var(--color-danger)]/10 p-4"
                    >
                      <p className="text-sm text-[var(--text-primary)]">
                        No pudimos cargar la tendencia.
                      </p>
                      <button
                        type="button"
                        onClick={() => refetchTrend()}
                        className="mt-2 text-xs font-semibold text-[var(--color-primary-strong)] hover:underline"
                      >
                        Reintentar
                      </button>
                    </div>
                  ) : visibleCategories.length === 0 || selectedTrend.length === 0 ? (
                    <div
                      role="status"
                      className="rounded-lg border border-dashed border-[var(--border-color)] p-5 text-center"
                    >
                      <p className="text-sm font-medium text-[var(--text-secondary)]">
                        Sin datos de tendencia
                      </p>
                      <p className="mt-1 text-xs text-[var(--text-tertiary)]">
                        No hay gastos categorizados en el período seleccionado.
                      </p>
                    </div>
                  ) : (
                    <>
                      {trendError && (
                        <QueryErrorBanner
                          message="No pudimos actualizar la tendencia."
                          onRetry={refetchTrend}
                        />
                      )}
                      <ResponsiveContainer
                        width="100%"
                        height={180}
                        role="img"
                        aria-label={`Tendencia de ${selectedNode.name}. La tabla siguiente contiene los mismos datos.`}
                      >
                        <BarChart
                          data={selectedTrend}
                          margin={{ top: 4, right: 8, left: 0, bottom: 0 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke="var(--chart-grid)"
                            vertical={false}
                          />
                          <XAxis
                            dataKey="month"
                            tick={{ fontSize: 12, fill: "var(--chart-text)" }}
                            axisLine={false}
                            tickLine={false}
                            tickFormatter={(value) => {
                              const [year, monthNumber] = String(value).split("-");
                              return `${MONTH_NAMES[parseInt(monthNumber) - 1]} ${year.slice(2)}`;
                            }}
                          />
                          <YAxis
                            tickFormatter={(value) => compactNumber(Number(value))}
                            tick={{ fontSize: 12, fill: "var(--chart-text)" }}
                            axisLine={false}
                            tickLine={false}
                            width={48}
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
                            formatter={currencyTooltipFormatter}
                            labelFormatter={(label) => {
                              const [year, monthNumber] = String(label).split("-");
                              return `${MONTH_NAMES[parseInt(monthNumber) - 1]} ${year}`;
                            }}
                          />
                          <Bar
                            dataKey="total"
                            name={selectedNode.name}
                            fill={selectedNode.color}
                            radius={[4, 4, 0, 0]}
                          >
                            {selectedTrend.map((entry) => (
                              <Cell
                                key={entry.month}
                                fill={selectedNode.color}
                                opacity={entry.month === month ? 1 : 0.55}
                              />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                      <table className="sr-only">
                        <caption className="sr-only">Tendencia de {selectedNode.name}</caption>
                        <thead>
                          <tr>
                            <th scope="col">Mes</th>
                            <th scope="col">Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selectedTrend.map((entry) => (
                            <tr key={entry.month}>
                              <td>{formatMonth(entry.month)}</td>
                              <td>{formatMoney(entry.total, "ARS")}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </>
                  )}
                </div>
              </section>

              <section aria-labelledby="category-detail-merchants">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3
                    id="category-detail-merchants"
                    className="text-sm font-semibold text-[var(--text-primary)]"
                  >
                    Top comercios
                  </h3>
                  <div
                    role="group"
                    aria-label="Ordenar comercios"
                    className="flex items-center gap-1 [&_button]:min-h-11 md:[&_button]:min-h-8"
                  >
                    <FilterChip
                      size="sm"
                      selected={merchantTab === "amount"}
                      onClick={() => setMerchantTab("amount")}
                    >
                      Por monto
                    </FilterChip>
                    <FilterChip
                      size="sm"
                      selected={merchantTab === "count"}
                      onClick={() => setMerchantTab("count")}
                    >
                      Por frecuencia
                    </FilterChip>
                  </div>
                </div>

                <div className="mt-3">
                  {merchantsLoading && merchantsData === undefined ? (
                    <div className="space-y-3" aria-busy="true">
                      {Array.from({ length: 4 }).map((_, index) => (
                        <div key={index} className="flex items-center gap-3">
                          <Skeleton className="h-2 w-2" variant="circle" />
                          <Skeleton className="h-3 w-32" variant="text" />
                          <Skeleton className="h-2 flex-1" />
                          <Skeleton className="h-3 w-16" variant="text" />
                        </div>
                      ))}
                    </div>
                  ) : merchantsError && merchantsData === undefined ? (
                    <div
                      role="alert"
                      className="rounded-lg border border-[var(--color-danger)]/30 bg-[var(--color-danger)]/10 p-4"
                    >
                      <p className="text-sm text-[var(--text-primary)]">
                        No pudimos cargar los comercios.
                      </p>
                      <button
                        type="button"
                        onClick={() => refetchMerchants()}
                        className="mt-2 text-xs font-semibold text-[var(--color-primary-strong)] hover:underline"
                      >
                        Reintentar
                      </button>
                    </div>
                  ) : sortedMerchants.length === 0 ? (
                    <div
                      role="status"
                      className="rounded-lg border border-dashed border-[var(--border-color)] p-5 text-center"
                    >
                      <p className="text-sm font-medium text-[var(--text-secondary)]">
                        Sin comercios
                      </p>
                      <p className="mt-1 text-xs text-[var(--text-tertiary)]">
                        No hay comercios para el mes y los filtros seleccionados.
                      </p>
                    </div>
                  ) : (
                    <>
                      {merchantsError && (
                        <QueryErrorBanner
                          message="No pudimos actualizar los comercios."
                          onRetry={refetchMerchants}
                        />
                      )}
                      <ul className="space-y-2">
                        {sortedMerchants.map((merchant, index) => {
                          const value =
                            merchantTab === "amount" ? merchant.total_amount : merchant.count;
                          const width = maxMerchantVal > 0 ? (value / maxMerchantVal) * 100 : 0;
                          return (
                            <li key={index}>
                              <button
                                type="button"
                                onClick={() =>
                                  navigate(
                                    `/expenses?q=${encodeURIComponent(
                                      merchant.description,
                                    )}&month=${month}`,
                                  )
                                }
                                className="flex min-h-11 w-full items-center gap-3 rounded-lg px-1 text-left transition-colors hover:bg-[var(--color-base-alt)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]"
                                title={`Ver gastos de ${merchant.description}`}
                              >
                                {getCategoryIcon(merchant.category_name) ? (
                                  <span
                                    aria-hidden="true"
                                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
                                    style={{
                                      backgroundColor:
                                        (merchant.category_color || "#3584e4") + "20",
                                      color: merchant.category_color || "#3584e4",
                                    }}
                                  >
                                    <SymbolicIcon
                                      name={getCategoryIcon(merchant.category_name)!}
                                      size={14}
                                    />
                                  </span>
                                ) : (
                                  <span
                                    aria-hidden="true"
                                    className="h-2 w-2 shrink-0 rounded-full"
                                    style={{
                                      backgroundColor:
                                        merchant.category_color || "var(--color-primary)",
                                    }}
                                  />
                                )}
                                <span className="min-w-0 flex-1 truncate text-sm text-[var(--text-primary)]">
                                  {toUpperCase(merchant.description)}
                                </span>
                                <span className="shrink-0 text-xs text-[var(--text-tertiary)]">
                                  {merchant.count}×
                                </span>
                                <span className="w-24 shrink-0 text-right text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                                  {formatMoney(merchant.total_amount, merchant.currency)}
                                </span>
                              </button>
                              <div
                                aria-hidden="true"
                                className="ml-11 mt-1 h-1 overflow-hidden rounded-full bg-[var(--color-base-alt)]"
                              >
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${width}%`,
                                    backgroundColor:
                                      merchant.category_color || "var(--color-primary)",
                                  }}
                                />
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </>
                  )}
                </div>
              </section>
            </div>
          )}
        </ChartCard>
      </div>
    </div>
  );
}
