import SymbolicIcon from "./SymbolicIcon";
import { formatMoney } from "../utils/format";

export interface CategoryBarItem {
  key: string;
  name: string;
  color: string;
  total: number;
  /** Share of the month total, as a fraction (0–1). */
  share: number;
  /** Child rows are indented under their parent category row. */
  depth?: 0 | 1;
  selected: boolean;
  onSelect: () => void;
}

interface CategoryBarsProps {
  items: CategoryBarItem[];
  ariaLabel: string;
}

/**
 * Horizontal category bars are the chart: length compares categories, while
 * the name, amount and share stay readable without a separate legend.
 *
 * The row is a native button with `aria-pressed`, so selection works with
 * keyboard and screen readers. The progress fill is decorative; the percentage
 * is already part of the accessible row text.
 */
export default function CategoryBars({ items, ariaLabel }: CategoryBarsProps) {
  const max = Math.max(...items.map((item) => item.total), 1);

  return (
    <ul aria-label={ariaLabel} className="space-y-1">
      {items.map((item) => {
        const sharePct = (item.share * 100).toLocaleString("es-AR", {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        });
        const width = Math.max(0, Math.min(100, (item.total / max) * 100));
        const isChild = item.depth === 1;

        return (
          <li key={item.key}>
            <button
              type="button"
              aria-pressed={item.selected}
              onClick={item.onSelect}
              className={`group flex min-h-11 w-full flex-col gap-1.5 rounded-lg px-2 py-2 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)] ${
                isChild ? "pl-6" : ""
              } ${
                item.selected
                  ? "bg-[var(--color-primary)]/10 ring-1 ring-inset ring-[var(--color-primary)]"
                  : "hover:bg-[var(--color-base-alt)]"
              }`}
            >
              <span className="flex w-full min-w-0 items-center gap-2">
                <span
                  aria-hidden="true"
                  className={`shrink-0 rounded-full ${isChild ? "h-2 w-2" : "h-2.5 w-2.5"}`}
                  style={{ backgroundColor: item.color }}
                />
                <span
                  className={`min-w-0 flex-1 truncate text-sm text-[var(--text-primary)] ${
                    isChild ? "font-normal" : "font-medium"
                  }`}
                >
                  {item.name}
                </span>
                <span className="shrink-0 text-xs tabular-nums text-[var(--text-tertiary)]">
                  {sharePct}%
                </span>
                <span className="shrink-0 text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                  {formatMoney(item.total, "ARS")}
                </span>
                <span
                  aria-hidden="true"
                  className={`shrink-0 text-[var(--color-primary-strong)] transition-opacity ${
                    item.selected ? "opacity-100" : "opacity-0"
                  }`}
                >
                  <SymbolicIcon name="check" size={14} />
                </span>
              </span>

              <span
                aria-hidden="true"
                className="block h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-base-alt)]"
              >
                <span
                  className="block h-full rounded-full transition-[width]"
                  style={{ width: `${width}%`, backgroundColor: item.color }}
                />
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
