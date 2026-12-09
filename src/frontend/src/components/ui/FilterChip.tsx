import type { ReactElement, ReactNode } from "react";

export interface FilterChipProps {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
  count?: number;
  dotColor?: string;
  size?: "sm" | "md";
  disabled?: boolean;
  className?: string;
}

const SIZE_CLASS = {
  sm: "min-h-8 px-2.5 py-1 text-xs",
  md: "min-h-9 px-3 py-1.5 text-sm",
} as const;

/**
 * Toggle chip for filter rows.
 *
 * It is a native button with `aria-pressed`, so keyboard and screen readers get
 * the selected state without extra wiring. The optional dot is decorative: the
 * accessible name stays the label plus the count.
 */
export default function FilterChip({
  selected,
  onClick,
  children,
  count,
  dotColor,
  size = "md",
  disabled = false,
  className = "",
}: FilterChipProps): ReactElement {
  const stateClass = selected
    ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--color-on-primary)]"
    : "border-[var(--border-color)] bg-transparent text-[var(--text-secondary)] hover:bg-[var(--color-base-alt)]";

  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={disabled ? undefined : onClick}
      className={`inline-flex max-md:min-h-11 max-md:min-w-11 items-center justify-center gap-1.5 rounded-full border font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)] disabled:cursor-not-allowed disabled:opacity-50 ${SIZE_CLASS[size]} ${stateClass} ${className}`.trim()}
    >
      {dotColor && (
        <span
          aria-hidden="true"
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ backgroundColor: dotColor }}
        />
      )}
      {children}
      {count !== undefined && <span className="text-xs">({count})</span>}
    </button>
  );
}
