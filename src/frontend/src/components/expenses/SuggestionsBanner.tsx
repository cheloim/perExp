import type { RefObject } from "react";
import SymbolicIcon from "../SymbolicIcon";

interface SuggestionsBannerProps {
  count: number;
  bannerRef: RefObject<HTMLDivElement | null>;
  onApproveAll: () => Promise<void> | void;
  onDiscardAll: () => Promise<void> | void;
}

/** Banner for pending AI category suggestions above the filter bar. */
export function SuggestionsBanner({
  count,
  bannerRef,
  onApproveAll,
  onDiscardAll,
}: SuggestionsBannerProps) {
  return (
    <div ref={bannerRef} className="card border-l-4 border-l-purple-500 bg-purple-500/5">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-4 sm:py-3">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-[var(--text-primary)] sm:text-sm">
            <SymbolicIcon
              name="sparkles"
              size={14}
              className="mr-1 inline-block align-[-2px] text-[var(--color-primary-strong)]"
            />
            {count} sugerencia
            {count !== 1 ? "s" : ""} de categoría
          </p>
          <p className="mt-0.5 hidden text-xs text-[var(--text-tertiary)] sm:block">
            Revisá las sugerencias inline y aplicá las que correspondan
          </p>
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <button
            onClick={() => void onApproveAll()}
            className="gnome-btn-secondary-round text-xs"
            title="Aplica las sugerencias con confianza alta (≥70%)"
          >
            Aplicar todas
          </button>
          <button
            onClick={() => void onDiscardAll()}
            className="text-xs text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
          >
            Descartar todas
          </button>
        </div>
      </div>
    </div>
  );
}
