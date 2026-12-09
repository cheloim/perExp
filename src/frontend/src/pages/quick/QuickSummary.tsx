import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getDashboard, getExpenses, getTagSummary } from "../../api/client";
import SymbolicIcon from "../../components/SymbolicIcon";
import { getCategoryIcon } from "../../utils/categoryIcon";
import { formatMoney, toUpperCase } from "../../utils/format";

const now = new Date();
const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

const MONTHS_ES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

function monthLabel(ym: string): string {
  const [y, m] = ym.split("-");
  return `${MONTHS_ES[parseInt(m, 10) - 1]} ${y}`;
}

type KpiSelection = "gasto" | "comparativa";

export default function QuickSummary() {
  const [selectedKpi, setSelectedKpi] = useState<KpiSelection>("gasto");

  const { data: dash, isLoading } = useQuery({
    queryKey: ["dashboard", "quick", currentMonth],
    queryFn: () => getDashboard({ month: currentMonth }),
  });

  const { data: cuentaData = [] } = useQuery({
    queryKey: ["tag-summary", "cuenta", currentMonth],
    queryFn: () => getTagSummary("cuenta"),
    staleTime: 60_000,
  });

  const { data: monthExpenses = [] } = useQuery({
    queryKey: ["expenses", "quick", currentMonth],
    queryFn: () => getExpenses({ month: currentMonth, limit: 20 }),
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20 text-[var(--text-secondary)] text-sm">
        Cargando...
      </div>
    );
  }

  // Per-currency totals for the KPI
  const byCurrency = dash?.by_currency ?? [];
  const arsEntry = byCurrency.find((c) => c.currency === "ARS");
  const arsTotal = arsEntry?.total ?? 0;
  const usdTotal = byCurrency.find((c) => c.currency === "USD")?.total ?? 0;

  // MoM comparison, currency-consistent (ARS vs ARS, issue #393 item 3).
  // For the current month compare against the previous month cut at the
  // same day (MTD); closed months use the full previous month.
  const useMtd = dash?.is_current_month === true;
  const prevArs = useMtd
    ? (arsEntry?.previous_mtd_total ?? arsEntry?.previous_total ?? 0)
    : (arsEntry?.previous_total ?? 0);
  const momPct = prevArs > 0 ? ((arsTotal - prevArs) / prevArs) * 100 : 0;
  const momLabel =
    Math.abs(momPct) < 1
      ? "≈ igual"
      : momPct > 0
        ? `↑ ${Math.abs(Math.round(momPct))}%`
        : `↓ ${Math.abs(Math.round(momPct))}%`;
  // Red when spending increased (bad), green when decreased (good)
  const momClass =
    momPct > 0
      ? "text-[var(--color-danger)]"
      : momPct < 0
        ? "text-[var(--color-success)]"
        : "text-[var(--text-tertiary)]";

  // Category comparison data (current vs previous/MTD)
  const categories = dash?.by_category ?? [];
  const catComparison = categories
    .filter((c) => (c.total ?? 0) > 0 || (c.previous_total ?? 0) > 0)
    .map((c) => {
      const cur = c.total ?? 0;
      const prev = useMtd
        ? (c.previous_mtd_total ?? c.previous_total ?? 0)
        : (c.previous_total ?? 0);
      const changePct = prev > 0 ? ((cur - prev) / prev) * 100 : cur > 0 ? 100 : 0;
      return {
        id: c.category_id ?? c.category_name,
        name: c.category_name,
        color: c.category_color || "#6b7280",
        current: cur,
        previous: prev,
        changePct,
      };
    })
    .sort((a, b) => b.current - a.current);

  // Top categories — total is mixed currency (same as platform web)
  const topCats = [...categories].sort((a, b) => b.total - a.total).slice(0, 5);
  const catMax = topCats[0]?.total ?? 1;

  // Month-filtered expenses
  const expenses = monthExpenses.filter((e) => !e.is_income);

  const kpiBtn = (kpi: KpiSelection) =>
    `min-w-0 rounded-xl p-3 text-left cursor-pointer active:scale-[0.97] transition-all ${
      selectedKpi === kpi
        ? "border-2 border-[var(--color-primary)] bg-[var(--color-primary)]/10"
        : "border border-[var(--border-color)]"
    }`;

  return (
    <div className="p-4 space-y-4">
      {/* Month header */}
      <div className="text-center">
        <h2 className="text-sm font-semibold text-[var(--text-secondary)]">
          {monthLabel(currentMonth)}
        </h2>
      </div>

      {/* KPI row */}
      <div className="grid grid-cols-2 gap-3">
        <button type="button" className={kpiBtn("gasto")} onClick={() => setSelectedKpi("gasto")}>
          <div className="flex items-center gap-2 text-[var(--text-tertiary)]">
            <SymbolicIcon name="card" size={18} className="flex-shrink-0 opacity-60" />
            <span className="text-xs">Gasto mes</span>
          </div>
          <div
            className="mt-1 text-base font-bold truncate text-[var(--text-primary)] tabular-nums"
            title={formatMoney(arsTotal, "ARS")}
          >
            {formatMoney(arsTotal, "ARS")}
          </div>
          {usdTotal > 0 && (
            <div
              className="text-sm text-[var(--text-tertiary)] truncate tabular-nums"
              title={formatMoney(usdTotal, "USD")}
            >
              + {formatMoney(usdTotal, "USD")}
            </div>
          )}
        </button>
        <button
          type="button"
          className={kpiBtn("comparativa")}
          onClick={() => setSelectedKpi("comparativa")}
        >
          <div className="flex items-center gap-2 text-[var(--text-secondary)]">
            <SymbolicIcon
              name="chart-bar"
              size={18}
              className="text-[var(--text-tertiary)] flex-shrink-0"
            />
            <span className="text-xs leading-snug">
              {useMtd ? "vs mismo día mes ant." : "vs mes anterior"}
            </span>
          </div>
          <div className={`mt-1 text-base font-bold truncate tabular-nums ${momClass}`}>
            {momLabel}
          </div>
        </button>
      </div>

      {/* Content based on selected KPI */}
      {selectedKpi === "comparativa" ? (
        /* Category comparison panel */
        catComparison.length > 0 && (
          <div className="bg-[var(--color-surface)] border border-[var(--border-color)] rounded-xl p-3">
            <div className="text-xs font-semibold text-[var(--color-primary-strong)] uppercase tracking-wider mb-3">
              Comparativa por categoría
            </div>
            <div className="space-y-2.5">
              {catComparison.map((cat) => {
                const isUp = cat.changePct > 0;
                const isNeutral = Math.abs(cat.changePct) < 1;
                const arrowColor = isUp
                  ? "var(--gnome-red-5)"
                  : isNeutral
                    ? "var(--text-tertiary)"
                    : "var(--gnome-green-5)";

                return (
                  <div key={cat.id} className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                        style={{ backgroundColor: cat.color }}
                        aria-hidden="true"
                      />
                      <span
                        className="text-xs text-[var(--text-primary)] font-medium flex-1 min-w-0 truncate"
                        title={toUpperCase(cat.name)}
                      >
                        {toUpperCase(cat.name)}
                      </span>
                      <span
                        className="text-xs font-semibold text-right tabular-nums"
                        style={{ color: arrowColor }}
                      >
                        {isNeutral
                          ? "≈"
                          : isUp
                            ? `↑${Math.abs(Math.round(cat.changePct))}%`
                            : `↓${Math.abs(Math.round(cat.changePct))}%`}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 pl-[18px]">
                      <span
                        className="text-sm font-semibold text-[var(--text-primary)] tabular-nums"
                        title={formatMoney(cat.current, "ARS")}
                      >
                        {formatMoney(cat.current, "ARS")}
                      </span>
                      <span
                        className="text-sm text-[var(--text-secondary)] tabular-nums min-w-0 truncate"
                        title={
                          cat.previous > 0
                            ? `Antes: ${formatMoney(cat.previous, "ARS")}`
                            : "Sin datos del mes anterior"
                        }
                      >
                        <span className="text-xs text-[var(--text-tertiary)]">antes </span>
                        {cat.previous > 0 ? formatMoney(cat.previous, "ARS") : "—"}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )
      ) : (
        /* Gasto mes content: Top Categories + Top Cuentas + Transactions */
        <>
          {/* Top categories */}
          {topCats.length > 0 && (
            <div className="bg-[var(--color-surface)] border border-[var(--border-color)] rounded-xl p-4">
              <div className="text-xs font-semibold text-[var(--color-primary-strong)] uppercase tracking-wider mb-3">
                Top Categorías
              </div>
              <div className="space-y-2.5">
                {topCats.map((cat) => (
                  <div
                    key={cat.category_id ?? cat.category_name}
                    className="flex items-center gap-2"
                  >
                    <span
                      className="w-3 h-3 rounded-full flex-shrink-0"
                      style={{ backgroundColor: cat.category_color || "#6b7280" }}
                    />
                    <span
                      className="text-xs text-[var(--text-primary)] font-medium flex-1 min-w-0 truncate"
                      title={toUpperCase(cat.category_name)}
                    >
                      {toUpperCase(cat.category_name)}
                    </span>
                    <div className="w-10 flex-shrink-0 h-2 bg-[var(--color-base-alt)] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${(cat.total / catMax) * 100}%`,
                          backgroundColor: cat.category_color || "var(--color-primary)",
                        }}
                      />
                    </div>
                    <span
                      className="text-sm text-[var(--text-secondary)] font-semibold max-w-[45%] truncate tabular-nums"
                      title={formatMoney(cat.total, "ARS")}
                    >
                      {formatMoney(cat.total, "ARS")}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Top Cuentas */}
          {(() => {
            const topCuentas = cuentaData
              .map((t) => {
                const monthEntry = t.monthly?.find((m) => m.month === currentMonth);
                return { ...t, current_amount: monthEntry?.total ?? 0 };
              })
              .filter((t) => t.current_amount > 0)
              .sort((a, b) => b.current_amount - a.current_amount)
              .slice(0, 3);
            return topCuentas.length > 0 ? (
              <div className="bg-[var(--color-surface)] border border-[var(--border-color)] rounded-xl p-4">
                <div className="text-xs font-semibold text-[var(--color-primary-strong)] uppercase tracking-wider mb-3">
                  Top Cuentas
                </div>
                <div className="space-y-2.5">
                  {topCuentas.map((t) => (
                    <div key={t.tag_id ?? "null"} className="flex items-center gap-2">
                      <span
                        className="w-3 h-3 rounded-full flex-shrink-0"
                        style={{ backgroundColor: t.tag_color }}
                      />
                      <span
                        className="text-xs text-[var(--text-primary)] font-medium flex-1 min-w-0 truncate"
                        title={t.tag_name}
                      >
                        {t.tag_name}
                      </span>
                      <span
                        className="text-sm text-[var(--text-secondary)] font-semibold whitespace-nowrap tabular-nums"
                        title={formatMoney(t.current_amount, "ARS")}
                      >
                        {formatMoney(t.current_amount, "ARS")}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null;
          })()}

          {/* Month transactions */}
          {expenses.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 px-1">
                <SymbolicIcon
                  name="list"
                  size={14}
                  className="text-[var(--color-primary-strong)]"
                />
                <span className="text-xs font-semibold text-[var(--color-primary-strong)] uppercase tracking-wider">
                  Transacciones de {monthLabel(currentMonth).split(" ")[0]}
                </span>
              </div>
              {expenses.map((exp) => (
                <div
                  key={exp.id}
                  className="flex items-center gap-2 bg-[var(--color-surface)] border border-[var(--border-color)] rounded-xl px-3 py-2.5"
                >
                  <span
                    className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 text-sm"
                    style={{ backgroundColor: (exp.category_color || "#6b7280") + "20" }}
                  >
                    {getCategoryIcon(exp.category_name) ? (
                      <SymbolicIcon name={getCategoryIcon(exp.category_name)!} size={14} />
                    ) : (
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: exp.category_color || "#6b7280" }}
                      />
                    )}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div
                      className="text-xs font-medium text-[var(--text-primary)] truncate"
                      title={exp.description}
                    >
                      {exp.description}
                    </div>
                    <div className="text-xs text-[var(--text-tertiary)]">
                      {toUpperCase(exp.category_name ?? "Sin cat.")}
                    </div>
                  </div>
                  <span
                    className="text-sm font-semibold text-[var(--text-primary)] whitespace-nowrap tabular-nums"
                    title={formatMoney(exp.amount, exp.currency)}
                  >
                    {formatMoney(exp.amount, exp.currency)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
