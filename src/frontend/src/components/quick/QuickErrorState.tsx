interface QuickErrorStateProps {
  title: string;
  onRetry: () => void;
}

/** Shared error state for the lightweight Quick View tabs. */
export default function QuickErrorState({ title, onRetry }: QuickErrorStateProps) {
  return (
    <div className="p-4">
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--color-surface)] p-4 text-center">
        <div className="mb-2 text-2xl" aria-hidden="true">
          ⚠️
        </div>
        <p className="text-sm font-semibold text-[var(--text-primary)]">{title}</p>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Revisá tu conexión e intentá de nuevo.
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 min-h-11 text-xs font-semibold text-[var(--color-primary-strong)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]/40"
        >
          Reintentar
        </button>
      </div>
    </div>
  );
}
