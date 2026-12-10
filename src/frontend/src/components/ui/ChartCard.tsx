import { useId } from "react";
import type { ReactNode } from "react";

interface ChartCardProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  legend?: ReactNode;
  footer?: ReactNode;
  className?: string;
  bodyClassName?: string;
}

/**
 * Shared analytical card. The title is rendered once; legends belong outside
 * the plot and pages keep their own query/empty/error states inside `children`.
 */
export default function ChartCard({
  title,
  subtitle,
  actions,
  children,
  legend,
  footer,
  className = "",
  bodyClassName = "",
}: ChartCardProps) {
  const titleId = useId();

  return (
    <article
      className={`card flex min-w-0 flex-col overflow-hidden ${className}`.trim()}
      aria-labelledby={titleId}
    >
      <header className="flex flex-shrink-0 flex-wrap items-start justify-between gap-3 px-4 pt-4 lg:px-5 lg:pt-5">
        <div className="min-w-0 flex-1">
          <h2
            id={titleId}
            className="truncate text-[15px] font-semibold text-[var(--text-primary)]"
          >
            {title}
          </h2>
          {subtitle && <p className="mt-0.5 text-xs text-[var(--text-tertiary)]">{subtitle}</p>}
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-2 max-md:[&_a]:min-h-11 max-md:[&_button]:min-h-11">
            {actions}
          </div>
        )}
      </header>

      <div className={`min-h-0 flex-1 px-4 pb-4 pt-3 lg:px-5 ${bodyClassName}`.trim()}>
        {children}
      </div>

      {legend && (
        <div className="flex-shrink-0 border-t border-[var(--border-color)] px-4 py-3 lg:px-5">
          {legend}
        </div>
      )}
      {footer && (
        <div className="flex-shrink-0 border-t border-[var(--border-color)] px-4 py-2.5 text-xs text-[var(--text-tertiary)] lg:px-5">
          {footer}
        </div>
      )}
    </article>
  );
}
