import { useState, useMemo, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { getDashboard, getCategoryTrend, getTopMerchants, getMyGroup } from "../api/client";
import { currencyTooltipFormatter, formatMoney, MonthSelector, toUpperCase } from "../utils/format";
import CategoryTreemap from "../components/CategoryTreemap";
import CategoryLegend from "../components/CategoryLegend";
import FilterChip from "../components/ui/FilterChip";
import Money from "../components/ui/Money";
import QueryState from "../components/ui/QueryState";
import { SkeletonCard } from "../components/ui/Skeleton";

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
  const [selectedCategoryName, setSelectedCategoryName] = useState<string | null>(null);
  const [trendMonths, setTrendMonths] = useState(6);
  const [merchantTab, setMerchantTab] = useState<"amount" | "count">("amount");
  const [personFilter, setPersonFilter] = useState<string | null>(null);
  const { data: group } = useQuery({
    queryKey: ["my-group"],
    queryFn: getMyGroup,
    staleTime: 300_000,
  });
  const members =
    group?.members?.map((m: { user_id: number; full_name: string }) => ({
      id: m.user_id,
      name: m.full_name,
    })) ?? [];

  const trendRangeLabel = useMemo(() => {
    const [y, m] = month.split("-").map(Number);
    const end = new Date(y, m - 1, 1);
    const start = new Date(y, m - 1 - (trendMonths - 1), 1);
    const fmt = (d: Date) => `${MONTH_NAMES[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`;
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
  const grandTotal = useMemo(() => categories.reduce((s, c) => s + c.total, 0), [categories]);

  // Issue #393: current month compares against the previous month cut at the
  // same day (MTD); closed months use the full previous month.
  const useMtd = summary?.is_current_month === true;
  const pickPrev = useCallback(
    (c: { previous_total?: number; previous_mtd_total?: number }) =>
      useMtd ? (c.previous_mtd_total ?? c.previous_total ?? 0) : (c.previous_total ?? 0),
    [useMtd],
  );

  const activeCat = selectedCategoryName
    ? (categories.find((c) => c.category_name === selectedCategoryName) ?? null)
    : null;

  const activeGroup = useMemo(() => {
    if (!selectedCategoryName || activeCat) return null;
    const children = categories.filter((c) => c.parent_name === selectedCategoryName);
    if (children.length === 0) return null;
    // Also include parent's own ID if it has a direct category entry
    const parentEntry = categories.find((c) => c.category_name === selectedCategoryName);
    const allIds = [
      ...(parentEntry?.category_id != null ? [parentEntry.category_id] : []),
      ...children.map((c) => c.category_id).filter((id): id is number => id != null),
    ];
    return {
      name: selectedCategoryName,
      color: children[0].parent_color ?? parentEntry?.category_color ?? "#6b7280",
      total: (parentEntry?.total ?? 0) + children.reduce((s, c) => s + c.total, 0),
      count: (parentEntry?.count ?? 0) + children.reduce((s, c) => s + c.count, 0),
      previous_total:
        (parentEntry?.previous_total ?? 0) +
        children.reduce((s, c) => s + (c.previous_total ?? 0), 0),
      previous_mtd_total:
        (parentEntry ? pickPrev(parentEntry) : 0) + children.reduce((s, c) => s + pickPrev(c), 0),
      childIds: allIds,
    };
  }, [selectedCategoryName, categories, activeCat, pickPrev]);

  const activeSelection = useMemo(() => {
    if (activeCat) {
      return {
        name: activeCat.category_name,
        color: activeCat.category_color,
        total: activeCat.total,
        count: activeCat.count,
        previous_total: activeCat.previous_total ?? 0,
        previous_mtd_total: pickPrev(activeCat),
        childIds: activeCat.category_id != null ? [activeCat.category_id] : [],
      };
    }
    return activeGroup;
  }, [activeCat, activeGroup, pickPrev]);

  const displayTotal = activeSelection ? activeSelection.total : (summary?.total_amount ?? 0);
  const displayCount = activeSelection ? activeSelection.count : (summary?.total_expenses ?? 0);
  const displayAvg = displayCount > 0 ? displayTotal / displayCount : 0;

  const previousTotal = useMemo(
    () =>
      activeSelection
        ? pickPrev(activeSelection)
        : (summary?.by_category?.reduce((s, c) => s + pickPrev(c), 0) ?? 0),
    [activeSelection, summary, pickPrev],
  );
  const pctChange =
    previousTotal > 0 ? ((displayTotal - previousTotal) / previousTotal) * 100 : null;

  const visibleCategories = trendData?.categories ?? [];

  const filteredMerchants = useMemo(() => {
    if (!activeSelection) return merchantsRaw;
    return merchantsRaw.filter((m) => {
      if (activeSelection.name === UNCATEGORIZED) {
        return m.category_name === null || m.category_name === UNCATEGORIZED;
      }
      // Direct category match
      const directMatch = m.category_name === activeSelection.name;
      if (directMatch) return true;
      // Parent category match — check if merchant belongs to a child
      const childNames = categories
        .filter((c) => c.parent_name === activeSelection.name)
        .map((c) => c.category_name);
      return childNames.length > 0 && childNames.includes(m.category_name ?? "");
    });
  }, [merchantsRaw, activeSelection, categories]);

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
            ...sortedMerchants.map((m) => (merchantTab === "amount" ? m.total_amount : m.count)),
          )
        : 1,
    [sortedMerchants, merchantTab],
  );

  const { chartData, topTrendCategories } = useMemo(() => {
    if (!trendData) return { chartData: [], topTrendCategories: [] };
    const cats = trendData.categories;
    const rows = trendData.rows as TrendRow[];

    if (cats.length <= 6) {
      return { chartData: rows, topTrendCategories: cats };
    }

    const totals = cats.map((c) => ({
      ...c,
      total: rows.reduce((s, r) => s + ((r[c.name] as number) || 0), 0),
    }));
    totals.sort((a, b) => b.total - a.total);
    const top5 = totals.slice(0, 5);
    const topNames = new Set(top5.map((c) => c.name));

    const otrosByMonth: Record<string, number> = {};
    for (const row of rows) {
      let otrosTotal = 0;
      for (const key of Object.keys(row)) {
        if (key === "month") continue;
        if (!topNames.has(key)) otrosTotal += (row[key] as number) || 0;
      }
      otrosByMonth[row.month] = otrosTotal;
    }

    const enrichedRows = rows.map((row) => ({
      ...row,
      Otros: otrosByMonth[row.month] || 0,
    }));

    const otherLine = {
      name: "Otros",
      color: "#94a3b8",
      total: Object.values(otrosByMonth).reduce((s, v) => s + v, 0),
    };
    return {
      chartData: enrichedRows,
      topTrendCategories: [...top5, otherLine],
    };
  }, [trendData]);

  const handleCategorySelect = (name: string | null) => {
    setSelectedCategoryName((prev) => (prev === name ? null : name));
  };

  const goToExpenses = () => {
    if (activeCat) {
      if (activeCat.category_id != null) {
        navigate(`/expenses?category_id=${activeCat.category_id}&month=${month}`);
      } else {
        navigate(`/expenses?uncategorized=1&month=${month}`);
      }
    } else if (activeGroup) {
      if (activeGroup.childIds.length > 0) {
        navigate(`/expenses?category_ids=${activeGroup.childIds.join(",")}&month=${month}`);
      } else {
        navigate(`/expenses?uncategorized=1&month=${month}`);
      }
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-semibold text-primary tracking-tight">Categorías</h1>
          {activeSelection && (
            <span className="text-sm text-[var(--text-tertiary)]">/ {activeSelection.name}</span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <MonthSelector
            value={month}
            onChange={(v) => {
              setMonth(v);
              setSelectedCategoryName(null);
              setPersonFilter(null);
            }}
          />
        </div>
      </div>

      {/* Summary cards */}
      {isLoading && summary === undefined ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4" aria-busy="true">
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
        </div>
      ) : summary !== undefined ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div
            className="card p-4 transition-all duration-200"
            style={
              activeSelection
                ? { borderTopColor: activeSelection.color, borderTopWidth: "2px" }
                : undefined
            }
          >
            <p className="text-xs font-medium text-[var(--text-primary)] mb-1">
              {activeSelection ? activeSelection.name : "Total"}
            </p>
            <div className="flex items-baseline gap-2">
              <p className="text-2xl font-bold text-[var(--text-primary)]">
                {formatMoney(displayTotal, "ARS")}
              </p>
              {pctChange !== null && (
                <span
                  className={`text-xs font-medium ${pctChange >= 0 ? "text-danger" : "text-success"}`}
                >
                  {pctChange >= 0 ? "↑" : "↓"} {Math.abs(pctChange).toFixed(0)}%
                </span>
              )}
            </div>
          </div>
          <div
            className="card p-4 transition-all duration-200"
            style={
              activeSelection
                ? { borderTopColor: activeSelection.color, borderTopWidth: "2px" }
                : undefined
            }
          >
            <p className="text-xs font-medium text-[var(--text-primary)] mb-1">Transacciones</p>
            <p className="text-2xl font-bold text-[var(--text-primary)]">{displayCount}</p>
          </div>
          <div
            className="card p-4 transition-all duration-200"
            style={
              activeSelection
                ? { borderTopColor: activeSelection.color, borderTopWidth: "2px" }
                : undefined
            }
          >
            <p className="text-xs font-medium text-[var(--text-primary)] mb-1">Promedio</p>
            <p className="text-2xl font-bold text-[var(--text-primary)]">
              {formatMoney(displayAvg, "ARS")}
            </p>
          </div>
        </div>
      ) : null}

      {/* Person filter chips */}
      {members.length > 1 && (
        <div
          role="group"
          aria-label="Filtrar por persona"
          className="flex items-center gap-2 flex-wrap px-1"
        >
          <span className="text-xs text-[var(--text-secondary)]">Persona:</span>
          {members.map((m) => (
            <FilterChip
              key={m.id}
              selected={personFilter === m.name}
              onClick={() => setPersonFilter(personFilter === m.name ? null : m.name)}
            >
              {m.name}
            </FilterChip>
          ))}
        </div>
      )}

      {/* Two-column: Treemap + Trend chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Treemap */}
        <div className="card p-6 flex flex-col lg:col-span-7">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-semibold text-primary">Distribución del mes</h2>
            {selectedCategoryName && (
              <button
                type="button"
                onClick={() => setSelectedCategoryName(null)}
                className="text-sm font-medium text-[var(--color-primary)] hover:underline"
              >
                Limpiar selección
              </button>
            )}
          </div>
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
            isEmpty={!summaryError && summary !== undefined && categories.length === 0}
            emptyTitle="Sin gastos categorizados"
            emptyDescription="No hay gastos para el mes seleccionado."
            skeleton={
              <div className="space-y-2">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-3 px-3 py-2.5">
                    <div className="w-2.5 h-2.5 rounded-full bg-[var(--color-base-alt)]" />
                    <div className="h-3 w-24 rounded bg-[var(--color-base-alt)]" />
                    <div className="flex-1 h-2 rounded-full bg-[var(--color-base-alt)]" />
                    <div className="h-3 w-16 rounded bg-[var(--color-base-alt)]" />
                  </div>
                ))}
              </div>
            }
          >
            <div className="flex-1 min-h-[300px]">
              <CategoryTreemap
                categories={categories}
                selectedCategoryName={selectedCategoryName}
                onSelect={handleCategorySelect}
              />
            </div>
            <CategoryLegend
              categories={categories}
              grandTotal={grandTotal}
              selectedCategoryName={selectedCategoryName}
              onSelect={handleCategorySelect}
            />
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
                  .filter((cat) => cat.total > 0)
                  .map((cat) => (
                    <tr key={`${cat.parent_name ?? ""}-${cat.category_name}`}>
                      <td>{cat.category_name}</td>
                      <td>{formatMoney(cat.total, "ARS")}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
            {activeSelection ? (
              <div className="mt-3 p-3 rounded-lg bg-[var(--color-base-alt)] border border-[var(--border-color)]">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: activeSelection.color }}
                    />
                    <span className="text-sm font-semibold text-[var(--text-primary)]">
                      {activeSelection.name}
                    </span>
                  </div>
                  <button
                    onClick={goToExpenses}
                    className="text-xs px-3 py-1 rounded-full bg-[var(--color-primary)] text-[var(--color-on-primary)] hover:brightness-110 active:scale-95 transition-all font-medium"
                  >
                    Ver gastos →
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                  <div className="text-[var(--text-primary)] font-semibold text-base">
                    {formatMoney(activeSelection.total, "ARS")}
                  </div>
                  <div className="text-[var(--text-secondary)]">
                    {activeSelection.count} transacciones
                  </div>
                  {grandTotal > 0 && (
                    <div className="text-[var(--text-secondary)]">
                      {((activeSelection.total / grandTotal) * 100).toFixed(1)}% del total
                    </div>
                  )}
                  {activeSelection.previous_total != null && activeSelection.previous_total > 0 ? (
                    <div
                      className={
                        activeSelection.total > activeSelection.previous_total
                          ? "text-danger"
                          : "text-success"
                      }
                    >
                      {activeSelection.total > activeSelection.previous_total ? "↑" : "↓"}{" "}
                      {Math.abs(
                        ((activeSelection.total - activeSelection.previous_total) /
                          activeSelection.previous_total) *
                          100,
                      ).toFixed(0)}
                      % {useMtd ? "vs mismo día mes ant." : "vs mes anterior"}
                    </div>
                  ) : activeSelection.previous_total === 0 ? (
                    <div className="text-[var(--text-tertiary)]">Nuevo este mes</div>
                  ) : null}
                </div>
              </div>
            ) : (
              <p className="text-xs text-[var(--text-secondary)] mt-3 text-center">
                Hacé clic en una categoría para ver detalles
              </p>
            )}
          </QueryState>
        </div>

        {/* Trend chart + Top Comercios */}
        <div className="flex flex-col gap-6 lg:col-span-5">
          <div className="card p-6">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-semibold text-primary">
                Tendencia — {trendRangeLabel}
              </h2>
              <div className="flex items-center gap-1">
                {[3, 6, 12].map((n) => (
                  <FilterChip
                    key={n}
                    size="sm"
                    selected={trendMonths === n}
                    onClick={() => setTrendMonths(n)}
                  >
                    <span aria-hidden="true">{n}m</span>
                    <span className="sr-only">{n} meses</span>
                  </FilterChip>
                ))}
              </div>
            </div>
            <QueryState
              isLoading={trendLoading}
              isError={trendError}
              hasData={trendData !== undefined}
              onRetry={refetchTrend}
              errorMessage={
                trendData
                  ? "No pudimos actualizar la tendencia."
                  : "No pudimos cargar la tendencia."
              }
              isEmpty={!trendError && visibleCategories.length === 0}
              emptyTitle="Sin datos de tendencia"
              emptyDescription="No hay gastos categorizados en el período seleccionado."
              skeleton={
                <div className="space-y-3 py-4">
                  <div className="h-4 w-full rounded bg-[var(--color-base-alt)]" />
                  <div className="h-[240px] rounded bg-[var(--color-base-alt)]" />
                  <div className="flex gap-4 justify-center">
                    {Array.from({ length: 3 }).map((_, i) => (
                      <div key={i} className="h-3 w-16 rounded bg-[var(--color-base-alt)]" />
                    ))}
                  </div>
                </div>
              }
            >
              <ResponsiveContainer width="100%" height={220}>
                <AreaChart data={chartData} margin={{ top: 4, right: 8, left: 4, bottom: 4 }}>
                  <defs>
                    {topTrendCategories.map((cat) => {
                      const gradId = `grad-${cat.name.replace(/[^a-zA-Z0-9]/g, "-")}`;
                      return (
                        <linearGradient key={gradId} id={gradId} x1="0" y1="0" x2="0" y2="1">
                          <stop
                            offset="0%"
                            stopColor={cat.color || "var(--chart-text)"}
                            stopOpacity={0.3}
                          />
                          <stop
                            offset="100%"
                            stopColor={cat.color || "var(--chart-text)"}
                            stopOpacity={0}
                          />
                        </linearGradient>
                      );
                    })}
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="var(--chart-grid)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="month"
                    tick={{ fontSize: 12, fill: "var(--chart-text)" }}
                    tickFormatter={(v: string) => {
                      const [y, m] = String(v).split("-");
                      return `${MONTH_NAMES[parseInt(m) - 1]} ${y.slice(2)}`;
                    }}
                  />
                  <YAxis
                    tickFormatter={(v) =>
                      new Intl.NumberFormat("es-AR", {
                        notation: "compact",
                      }).format(v)
                    }
                    tick={{ fontSize: 12, fill: "var(--chart-text)" }}
                    width={52}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--chart-tooltip-bg)",
                      borderColor: "var(--chart-tooltip-border)",
                      color: "var(--chart-tooltip-text)",
                    }}
                    itemStyle={{ color: "var(--chart-tooltip-text)" }}
                    formatter={currencyTooltipFormatter}
                    labelFormatter={(l) => {
                      const [y, m] = String(l).split("-");
                      return `${MONTH_NAMES[parseInt(m) - 1]} ${y}`;
                    }}
                  />
                  {topTrendCategories.map((cat) => {
                    const gradId = `grad-${cat.name.replace(/[^a-zA-Z0-9]/g, "-")}`;
                    return (
                      <Area
                        key={cat.name}
                        type="monotone"
                        dataKey={cat.name}
                        stroke={cat.color || "var(--chart-text)"}
                        fill={`url(#${gradId})`}
                        strokeWidth={selectedCategoryName === cat.name ? 3 : 2}
                        strokeOpacity={
                          selectedCategoryName && selectedCategoryName !== cat.name ? 0.2 : 1
                        }
                        fillOpacity={
                          selectedCategoryName && selectedCategoryName !== cat.name ? 0.05 : 1
                        }
                        dot={{ r: 3, fill: cat.color || "var(--chart-text)" }}
                        activeDot={{
                          r: 5,
                          onClick: () => handleCategorySelect(cat.name),
                        }}
                        connectNulls
                      />
                    );
                  })}
                </AreaChart>
              </ResponsiveContainer>

              <div
                role="group"
                aria-label="Series de la tendencia"
                className="mt-3 flex flex-wrap gap-x-4 gap-y-2 border-t border-[var(--border-color)] pt-3"
              >
                {topTrendCategories.map((cat) => {
                  const selected = selectedCategoryName === cat.name;
                  const faded = selectedCategoryName !== null && !selected;
                  return (
                    <button
                      key={cat.name}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => handleCategorySelect(cat.name)}
                      className={`inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]/40 ${
                        faded ? "opacity-40" : ""
                      } ${selected ? "font-semibold text-[var(--text-primary)]" : "text-[var(--text-secondary)]"}`}
                    >
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: cat.color || "var(--chart-text)" }}
                      />
                      {cat.name}
                    </button>
                  );
                })}
              </div>
            </QueryState>
          </div>

          {/* Top Comercios */}
          <div className="card p-6 flex-1">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-semibold text-primary">
                Top Comercios
                {activeSelection && (
                  <span className="ml-2 text-xs text-[var(--text-secondary)]">
                    — {activeSelection.name}
                  </span>
                )}
              </h2>
              <div role="group" aria-label="Ordenar comercios" className="flex items-center gap-1">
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

            <QueryState
              isLoading={merchantsLoading}
              isError={merchantsError}
              hasData={merchantsData !== undefined}
              onRetry={refetchMerchants}
              errorMessage={
                merchantsData
                  ? "No pudimos actualizar los comercios."
                  : "No pudimos cargar los comercios."
              }
              isEmpty={
                !merchantsError && merchantsData !== undefined && sortedMerchants.length === 0
              }
              emptyTitle="Sin comercios"
              emptyDescription="No hay comercios para el mes y los filtros seleccionados."
              skeleton={
                <div className="space-y-3">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="flex items-center gap-3">
                      <div className="w-2 h-2 rounded-full bg-[var(--color-base-alt)]" />
                      <div className="h-3 w-32 rounded bg-[var(--color-base-alt)]" />
                      <div className="flex-1 h-2 rounded-full bg-[var(--color-base-alt)]" />
                      <div className="h-3 w-16 rounded bg-[var(--color-base-alt)]" />
                    </div>
                  ))}
                </div>
              }
            >
              <div className="space-y-3">
                {sortedMerchants.map((m, i) => {
                  const val = merchantTab === "amount" ? m.total_amount : m.count;
                  const pct = maxMerchantVal > 0 ? (val / maxMerchantVal) * 100 : 0;
                  return (
                    <div key={i} className="flex items-center gap-3 group/merchant">
                      <span
                        className="w-2 h-2 rounded-full flex-shrink-0"
                        style={{
                          backgroundColor: m.category_color || "var(--color-primary)",
                        }}
                      />
                      <button
                        onClick={() =>
                          navigate(
                            `/expenses?q=${encodeURIComponent(m.description)}&month=${month}`,
                          )
                        }
                        className="text-xs text-[var(--text-secondary)] min-w-0 truncate flex-shrink-0 max-w-[180px] text-left hover:text-[var(--text-primary)] transition-colors"
                        title={`Ver gastos de ${m.description}`}
                      >
                        {toUpperCase(m.description)}
                      </button>
                      <div className="flex-1 h-2 bg-[var(--color-base-alt)] rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: m.category_color || "var(--color-primary)",
                          }}
                        />
                      </div>
                      <span className="flex-shrink-0 w-24 text-right text-[var(--text-tertiary)]">
                        {merchantTab === "amount" ? (
                          <Money amount={m.total_amount} currency={m.currency} />
                        ) : (
                          <span className="text-sm">{m.count}×</span>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            </QueryState>
          </div>
        </div>
      </div>
    </div>
  );
}
