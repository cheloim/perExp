import { Link } from "react-router-dom";
import { Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from "recharts";
import ChartCard from "../ui/ChartCard";
import EmptyState from "../ui/EmptyState";
import { formatMoney, percentCurrencyTooltipFormatter } from "../../utils/format";
import { formatMonth } from "../../utils/period";
import type { DashboardCategory, DashboardPieDatum } from "./types";

interface CategorySpendingCardProps {
  month: string;
  categories: DashboardCategory[];
  categoryCount: number;
  categoryColorMap: Map<string, string>;
  pieData: DashboardPieDatum[];
  selectedCategory: string | null;
  onCategorySelect: (name: string) => void;
  onClearCategory: () => void;
}

export default function CategorySpendingCard({
  month,
  categories,
  categoryCount,
  categoryColorMap,
  pieData,
  selectedCategory,
  onCategorySelect,
  onClearCategory,
}: CategorySpendingCardProps) {
  return (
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
              onClick={onClearCategory}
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
                onClick={(entry) => onCategorySelect(String(entry.name ?? ""))}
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
                previousTotal > 0 ? ((category.total - previousTotal) / previousTotal) * 100 : 0;
              return (
                <button
                  key={index}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onCategorySelect(category.category_name)}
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
  );
}
