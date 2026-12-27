import Money from "../ui/Money";
import { fmtPct } from "./investmentMeta";
import type { UsdRate } from "./types";

export function PnlChip({
  pnl,
  pnl_pct,
  currency,
  showInUsd,
  usdRate,
  compact = false,
}: {
  pnl: number | null;
  pnl_pct: number | null;
  currency: string;
  showInUsd?: boolean;
  usdRate?: UsdRate;
  compact?: boolean;
}) {
  if (pnl === null) return <span className="text-tertiary text-xs">—</span>;
  const pos = pnl >= 0;
  const displayPnl = showInUsd && usdRate && currency === "ARS" ? pnl / usdRate.rate : pnl;
  const displayCurrency = showInUsd && usdRate && currency === "ARS" ? "USD" : currency;
  return (
    <div className={compact ? "flex items-center gap-1.5" : "flex flex-col items-end gap-0.5"}>
      <span
        className={`inline-flex items-center gap-0.5 font-semibold ${
          compact ? "text-xs" : "text-sm"
        } ${pos ? "text-[var(--color-success-text)]" : "text-[var(--color-danger-text)]"}`}
      >
        {pos ? "+" : ""}
        <Money amount={displayPnl} currency={displayCurrency} size={compact ? "sm" : "md"} />
      </span>
      {pnl_pct !== null && (
        <span
          className={`${pos ? "text-[var(--color-success-text)]" : "text-[var(--color-danger-text)]"} ${
            compact ? "text-[11px] font-normal opacity-80" : "text-xs"
          }`}
        >
          {fmtPct(pnl_pct)}
        </span>
      )}
    </div>
  );
}
