import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  subtitle?: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
  className?: string;
  actionsClassName?: string;
}

/**
 * Page identity and actions. Uses the cross-site type scale: 28 px desktop,
 * 24 px mobile; the status badge always starts on its own line on mobile.
 */
export default function PageHeader({
  title,
  subtitle,
  badge,
  actions,
  className = "",
  actionsClassName = "",
}: PageHeaderProps) {
  return (
    <header
      className={`flex flex-col gap-3 md:flex-row md:items-start md:justify-between ${className}`.trim()}
    >
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)] md:text-[28px]">
          {title}
        </h1>
        {(subtitle || badge) && (
          <div className="mt-1 flex flex-col items-start gap-1 md:flex-row md:flex-wrap md:items-center md:gap-2">
            {subtitle && (
              <p className="text-xs text-[var(--text-secondary)] md:text-[13px]">{subtitle}</p>
            )}
            {badge}
          </div>
        )}
      </div>
      {actions && (
        <div
          className={`flex w-full flex-wrap items-center gap-2 max-md:[&_a]:min-h-11 max-md:[&_button]:min-h-11 md:w-auto md:justify-end ${actionsClassName}`.trim()}
        >
          {actions}
        </div>
      )}
    </header>
  );
}
