import { formatMonth, shiftMonth } from "../utils/period";
import { MONTHS_ES_SHORT } from "../utils/format";

/**
 * Compact month navigation shared by Dashboard, Budget and Expenses.
 *
 * It only owns the label and the arrows; the caller decides how the month is
 * stored (the shared `usePeriod` hook writes `?month=YYYY-MM`).
 */
export default function PeriodNavigator({
  month,
  onChange,
  className = "",
  compact = false,
}: {
  month: string;
  onChange: (month: string) => void;
  className?: string;
  /** Mobile list pages use a month chip instead of the two arrow buttons. */
  compact?: boolean;
}) {
  if (compact) {
    const options = Array.from({ length: 25 }, (_, index) => shiftMonth(month, index - 12));
    return (
      <label className={`relative inline-flex shrink-0 items-center ${className}`.trim()}>
        <span className="sr-only">Período</span>
        <select
          value={month}
          onChange={(event) => onChange(event.target.value)}
          className="h-11 appearance-none rounded-full border border-[var(--border-color)] bg-[var(--color-surface)] pl-3 pr-8 text-sm font-medium text-[var(--text-primary)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/30"
        >
          {options.map((option) => {
            const [year, monthNumber] = option.split("-");
            return (
              <option key={option} value={option}>
                {MONTHS_ES_SHORT[Number(monthNumber) - 1]} {year}
              </option>
            );
          })}
        </select>
        <svg
          width="12"
          height="12"
          viewBox="0 0 12 12"
          fill="none"
          aria-hidden="true"
          className="pointer-events-none absolute right-2.5 text-[var(--text-secondary)]"
        >
          <path
            d="M3 4.5L6 7.5L9 4.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </label>
    );
  }

  return (
    <nav
      aria-label="Período"
      className={`inline-flex items-center gap-1 rounded-full border border-[var(--border-color)] bg-[var(--color-surface)] px-1 py-0.5 ${className}`}
    >
      <button
        type="button"
        onClick={() => onChange(shiftMonth(month, -1))}
        aria-label="Mes anterior"
        title="Mes anterior"
        className="h-11 w-11 rounded-full max-md:text-lg md:h-7 md:w-7 text-base leading-none text-[var(--text-secondary)] transition-colors hover:bg-[var(--color-base-alt)] hover:text-[var(--color-primary-strong)]"
      >
        ‹
      </button>
      <span
        aria-live="polite"
        className="min-w-[8.5rem] text-center text-sm font-medium text-[var(--text-primary)]"
      >
        {formatMonth(month)}
      </span>
      <button
        type="button"
        onClick={() => onChange(shiftMonth(month, 1))}
        aria-label="Mes siguiente"
        title="Mes siguiente"
        className="h-11 w-11 rounded-full max-md:text-lg md:h-7 md:w-7 text-base leading-none text-[var(--text-secondary)] transition-colors hover:bg-[var(--color-base-alt)] hover:text-[var(--color-primary-strong)]"
      >
        ›
      </button>
    </nav>
  );
}
