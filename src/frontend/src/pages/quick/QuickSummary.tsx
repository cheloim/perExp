import { useQuery } from "@tanstack/react-query";
import { getDashboard, getExpenses, getTagSummary } from "../../api/client";
import EmptyState from "../../components/ui/EmptyState";
import QuickErrorState from "../../components/quick/QuickErrorState";
import SymbolicIcon from "../../components/SymbolicIcon";
import { getCategoryIcon } from "../../utils/categoryIcon";
import { formatDateDMY, formatMoney, toUpperCase } from "../../utils/format";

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

export default function QuickSummary() {
  const {
    data: dash,
    isLoading,
    isError,
    refetch,
  } = useQuery({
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

  if (isError) {
    return (
      <QuickErrorState
        title="No pudimos cargar el resumen."
        onRetry={() => {
          void refetch();
        }}
      />
    );
  }

  // Per-currency breakdown for the subline. The headline uses the
  // ARS-equivalent total so it reconciles with the category totals.
  const byCurrency = dash?.by_currency ?? [];
  const arsEntry = byCurrency.find((c) => c.currency === "ARS");
  const arsTotal = arsEntry?.total ?? 0;
  const usdTotal = byCurrency.find((c) => c.currency === "USD")?.total ?? 0;
  const totalAmount = dash?.total_amount ?? arsTotal;

  const useMtd = dash?.is_current_month === true;
  const previousTotal = useMtd
    ? (dash?.previous_mtd_total ?? dash?.previous_total ?? 0)
    : (dash?.previous_total ?? 0);
  const momPct = previousTotal > 0 ? ((totalAmount - previousTotal) / previousTotal) * 100 : 0;
  const momLabel =
    Math.abs(momPct) < 1
      ? "≈ igual"
      : momPct > 0
        ? `↑ ${Math.abs(Math.round(momPct))}%`
        : `↓ ${Math.abs(Math.round(momPct))}%`;
  const momClass =
    momPct > 0
      ? "text-[var(--color-danger-text)]"
      : momPct < 0
        ? "text-[var(--color-success-text)]"
        : "text-[var(--text-tertiary)]";

  const categories = dash?.by_category ?? [];
  const catComparison = categories
    .filter((c) => (c.total ?? 0) > 0 || (c.previous_total ?? 0) > 0)
    .map((c) => {
      const current = c.total ?? 0;
      const previous = useMtd
        ? (c.previous_mtd_total ?? c.previous_total ?? 0)
        : (c.previous_total ?? 0);
      const changePct =
        previous > 0 ? ((current - previous) / previous) * 100 : current > 0 ? 100 : 0;
      return {
        id: c.category_id ?? c.category_name,
        name: c.category_name,
        color: c.category_color || "#6b7280",
        current,
        previous,
        changePct,
      };
    })
    .sort((a, b) => b.current - a.current);

  const topCats = [...categories].sort((a, b) => b.total - a.total).slice(0, 5);
  const catMax = topCats[0]?.total ?? 1;
  const topChange = [...catComparison]
    .filter((cat) => cat.previous > 0 && Math.abs(cat.changePct) >= 1)
    .sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct))[0];

  const expenses = monthExpenses.filter((e) => !e.is_income);
  const topCuentas = cuentaData
    .map((t) => {
      const monthEntry = t.monthly?.find((m) => m.month === currentMonth);
      return { ...t, current_amount: monthEntry?.total ?? 0 };
    })
    .filter((t) => t.current_amount > 0)
    .sort((a, b) => b.current_amount - a.current_amount)
    .slice(0, 3);

  return (
    <div className="p-4 space-y-4">
      <div className="text-center">
        <h2 className="text-sm font-semibold text-[var(--text-secondary)]">
          {monthLabel(currentMonth)}
        </h2>
      </div>

      {/* Stable KPIs: they inform, they do not replace the list below. */}
      <div className="grid grid-cols-2 gap-3">
        <div className="min-w-0 rounded-xl border border-[var(--border-color)] bg-[var(--color-surface)] p-3">
          <div className="flex items-center gap-2 text-[var(--text-tertiary)]">
            <SymbolicIcon name="card" size={18} className="flex-shrink-0 opacity-60" />
            <span className="text-xs">Gasto del mes</span>
          </div>
          <div
            className="mt-1 text-base font-bold truncate text-[var(--text-primary)] tabular-nums"
            title={formatMoney(totalAmount, "ARS")}
          >
            {formatMoney(totalAmount, "ARS")}
          </div>
          {usdTotal > 0 && (
            <div className="text-sm text-[var(--text-tertiary)] truncate tabular-nums">
              incluye {formatMoney(usdTotal, "USD")}
            </div>
          )}
        </div>
        <div className="min-w-0 rounded-xl border border-[var(--border-color)] bg-[var(--color-surface)] p-3">
          <div className="flex items-center gap-2 text-[var(--text-secondary)]">
            <SymbolicIcon
              name="chart-bar"
              size={18}
              className="text-[var(--text-tertiary)] flex-shrink-0"
            />
            <span className="text-xs leading-snug">
              {useMtd ? "vs. mismo día" : "vs. mes anterior"}
            </span>
          </div>
          <div className={`mt-1 text-base font-bold truncate tabular-nums ${momClass}`}>
            {momLabel}
          </div>
          <div className="text-xs text-[var(--text-tertiary)]">
            {useMtd ? "corte mismo día" : "mes completo"}
          </div>
        </div>
      </div>

      {topChange && (
        <div className="flex gap-2 rounded-xl border border-[var(--color-primary)]/20 bg-[var(--color-primary)]/5 p-3">
          <SymbolicIcon
            name="sparkles"
            size={16}
            className="mt-0.5 flex-shrink-0 text-[var(--color-primary-strong)]"
          />
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            <b className="text-[var(--text-primary)]">{toUpperCase(topChange.name)}</b>{" "}
            {topChange.changePct > 0 ? "subió" : "bajó"}{" "}
            <b className="text-[var(--text-primary)]">
              {Math.abs(Math.round(topChange.changePct))}%
            </b>{" "}
            vs. {useMtd ? "el mismo día del mes anterior" : "el mes anterior"}.
          </p>
        </div>
      )}

      {topCats.length === 0 && expenses.length === 0 ? (
        <EmptyState
          variant="illustration"
          icon="list"
          title="Todavía no hay gastos este mes"
          description="Usá el + para cargar el primero."
        />
      ) : (
        <>
          {topCats.length > 0 && (
            <div className="bg-[var(--color-surface)] border border-[var(--border-color)] rounded-xl p-4">
              <div className="text-xs font-semibold text-[var(--color-primary-strong)] uppercase tracking-wider mb-3">
                Top categorías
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

          {catComparison.length > 0 && (
            <div className="bg-[var(--color-surface)] border border-[var(--border-color)] rounded-xl p-4">
              <div className="text-xs font-semibold text-[var(--color-primary-strong)] uppercase tracking-wider mb-3">
                Comparativa por categoría
              </div>
              <div className="space-y-2">
                {catComparison.slice(0, 4).map((cat) => {
                  const isUp = cat.changePct > 0;
                  const isNeutral = Math.abs(cat.changePct) < 1;
                  return (
                    <div key={cat.id} className="flex items-center gap-2 text-xs">
                      <span
                        className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                        style={{ backgroundColor: cat.color }}
                        aria-hidden="true"
                      />
                      <span className="flex-1 min-w-0 truncate text-[var(--text-primary)] font-medium">
                        {toUpperCase(cat.name)}
                      </span>
                      <span
                        className={`font-semibold tabular-nums ${
                          isNeutral
                            ? "text-[var(--text-tertiary)]"
                            : isUp
                              ? "text-[var(--color-danger-text)]"
                              : "text-[var(--color-success-text)]"
                        }`}
                      >
                        {isNeutral
                          ? "≈"
                          : isUp
                            ? `↑${Math.abs(Math.round(cat.changePct))}%`
                            : `↓${Math.abs(Math.round(cat.changePct))}%`}
                      </span>
                      <span className="w-20 text-right text-[var(--text-secondary)] tabular-nums">
                        {formatMoney(cat.current, "ARS")}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {topCuentas.length > 0 && (
            <div className="bg-[var(--color-surface)] border border-[var(--border-color)] rounded-xl p-4">
              <div className="text-xs font-semibold text-[var(--color-primary-strong)] uppercase tracking-wider mb-3">
                Top cuentas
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
                    <span className="text-sm text-[var(--text-secondary)] font-semibold whitespace-nowrap tabular-nums">
                      {formatMoney(t.current_amount, "ARS")}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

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
              {expenses.map((exp) => {
                const icon = getCategoryIcon(exp.category_name);
                return (
                  <div
                    key={exp.id}
                    className="flex items-center gap-2 bg-[var(--color-surface)] border border-[var(--border-color)] rounded-xl px-3 py-2.5"
                  >
                    <span
                      className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 text-sm"
                      style={{ backgroundColor: (exp.category_color || "#6b7280") + "20" }}
                    >
                      {icon ? (
                        <SymbolicIcon name={icon} size={14} />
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
                        {toUpperCase(exp.category_name ?? "Sin cat.")} · {formatDateDMY(exp.date)}
                      </div>
                    </div>
                    <span className="text-sm font-semibold text-[var(--text-primary)] whitespace-nowrap tabular-nums">
                      {formatMoney(exp.amount, exp.currency)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
