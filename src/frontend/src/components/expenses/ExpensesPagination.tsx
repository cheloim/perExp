import { hasMorePages, paginationLabel } from "../../utils/pagination";

interface ExpensesPaginationProps {
  shown: number;
  total: number | undefined;
  visibleCount: number;
  onShowMore: () => void;
}

/**
 * Footer with the filtered total and the "Ver más" button while the API still
 * has pages to load.
 */
export function ExpensesPagination({
  shown,
  total,
  visibleCount,
  onShowMore,
}: ExpensesPaginationProps) {
  if (shown === 0) return null;

  return (
    <div className="flex items-center justify-between">
      <p className="text-xs text-[var(--text-secondary)]" aria-live="polite">
        {paginationLabel(shown, total)}
      </p>
      {hasMorePages(shown, total, visibleCount) && (
        <button
          onClick={onShowMore}
          className="text-xs text-[var(--color-primary-strong)] hover:underline font-medium"
        >
          Ver más gastos
        </button>
      )}
    </div>
  );
}
