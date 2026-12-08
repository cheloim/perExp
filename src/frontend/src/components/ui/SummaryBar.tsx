import type { ReactNode } from "react";
import { Link } from "react-router-dom";

export interface SummaryItem {
  label: string;
  value: ReactNode;
  meta?: ReactNode;
  href?: string;
  tone?: "default" | "danger" | "success" | "warning";
}

interface SummaryBarProps {
  items: SummaryItem[];
  ariaLabel: string;
  className?: string;
}

const toneClass = {
  default: "text-[var(--text-primary)]",
  danger: "text-[var(--color-danger-text)]",
  success: "text-[var(--color-success-text)]",
  warning: "text-[var(--color-warning-text)]",
} as const;

/**
 * Cross-site KPI strip. One surface, four cells on desktop and 2×2 on mobile.
 * This is the only KPI layout: pages should not mix it with separate KPI cards.
 */
export default function SummaryBar({ items, ariaLabel, className = "" }: SummaryBarProps) {
  return (
    <section
      aria-label={ariaLabel}
      className={`grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--border-color)] shadow-[var(--shadow-sm)] lg:grid-cols-4 ${className}`.trim()}
    >
      {items.map((item, index) => {
        const content = (
          <>
            <span className="block truncate text-xs font-semibold uppercase tracking-wide text-[var(--text-tertiary)]">
              {item.label}
            </span>
            <span
              className={`mt-1 block truncate text-[17px] font-bold tabular-nums lg:text-xl ${
                toneClass[item.tone ?? "default"]
              }`}
            >
              {item.value}
            </span>
            {item.meta && (
              <span className="mt-1 block truncate text-xs text-[var(--text-tertiary)]">
                {item.meta}
              </span>
            )}
          </>
        );

        const cellClass = "min-w-0 bg-[var(--color-surface)] p-3.5 transition-colors lg:p-4";

        return item.href ? (
          <Link
            key={`${item.label}-${index}`}
            to={item.href}
            className={`${cellClass} hover:bg-[var(--color-base-alt)]`}
          >
            {content}
          </Link>
        ) : (
          <div key={`${item.label}-${index}`} className={cellClass}>
            {content}
          </div>
        );
      })}
    </section>
  );
}
