import type { ReactElement } from "react";

import Money from "./ui/Money";
import type { CategorySummary } from "../types";

export interface CategoryLegendProps {
  categories: CategorySummary[];
  grandTotal: number;
  selectedCategoryName: string | null;
  onSelect: (name: string) => void;
}

const TOP_COUNT = 6;

/**
 * Visible legend for the category treemap.
 *
 * Small treemap cells cannot render a label, so the legend is the readable
 * fallback: it keeps the top categories on screen and always appends the
 * selected one, even when it falls outside the top six.
 */
export default function CategoryLegend({
  categories,
  grandTotal,
  selectedCategoryName,
  onSelect,
}: CategoryLegendProps): ReactElement {
  if (categories.length === 0 || grandTotal <= 0) {
    return <p className="text-sm text-[var(--text-secondary)]">Sin datos</p>;
  }

  const sorted = [...categories].sort((a, b) => b.total - a.total);
  const visible = sorted.filter((category) => category.total > 0).slice(0, TOP_COUNT);

  if (
    selectedCategoryName &&
    !visible.some((category) => category.category_name === selectedCategoryName)
  ) {
    const selected = sorted.find((category) => category.category_name === selectedCategoryName);
    if (selected) visible.push(selected);
  }

  return (
    <div
      role="group"
      aria-label="Leyenda de categorías"
      className="mt-4 border-t border-[var(--border-color)] pt-4"
    >
      <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
        {visible.map((category) => {
          const selected = category.category_name === selectedCategoryName;
          const pct = (category.total / grandTotal) * 100;

          return (
            <button
              key={`${category.parent_name ?? ""}-${category.category_name}`}
              type="button"
              aria-pressed={selected}
              onClick={() => onSelect(category.category_name)}
              className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)] ${
                selected ? "bg-[var(--color-base-alt)]" : "hover:bg-[var(--color-base-alt)]"
              }`}
            >
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: category.category_color }}
              />
              <span className="min-w-0 flex-1 truncate text-sm text-[var(--text-primary)]">
                {category.category_name}
              </span>
              <Money amount={category.total} currency="ARS" />
              <span className="w-12 shrink-0 text-right text-xs text-[var(--text-tertiary)]">
                {pct.toLocaleString("es-AR", {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 1,
                })}
                %
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
