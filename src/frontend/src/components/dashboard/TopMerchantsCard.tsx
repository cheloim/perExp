import ChartCard from "../ui/ChartCard";
import EmptyState from "../ui/EmptyState";
import { formatMoney, toUpperCase } from "../../utils/format";
import { formatMonth } from "../../utils/period";
import type { TopMerchant } from "../../types";

interface TopMerchantsCardProps {
  month: string;
  topMerchants: TopMerchant[];
  topMerchantMax: number;
}

export default function TopMerchantsCard({
  month,
  topMerchants,
  topMerchantMax,
}: TopMerchantsCardProps) {
  return (
    <ChartCard
      title="Top comercios"
      subtitle={`Por monto · ${formatMonth(month)}`}
      footer={topMerchants.length > 0 ? `${topMerchants.length} comercios` : undefined}
    >
      {topMerchants.length === 0 ? (
        <EmptyState
          icon="bank"
          title="Sin datos"
          description="Los comercios con más gasto aparecerán aquí"
        />
      ) : (
        <ul className="space-y-2.5">
          {topMerchants.map((merchant, index) => {
            const width = topMerchantMax > 0 ? (merchant.total_amount / topMerchantMax) * 100 : 0;
            return (
              <li key={index}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 flex-shrink-0 rounded-full"
                      style={{ backgroundColor: merchant.category_color || "#94a3b8" }}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                        {toUpperCase(merchant.description)}
                      </p>
                      {merchant.category_name && (
                        <p className="truncate text-xs text-[var(--text-tertiary)]">
                          {merchant.category_name}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-shrink-0 items-center gap-2">
                    <span className="text-xs text-[var(--text-tertiary)]">{merchant.count}x</span>
                    <span className="text-sm font-semibold text-[var(--text-primary)]">
                      {formatMoney(merchant.total_amount, merchant.currency)}
                    </span>
                  </div>
                </div>
                <div
                  aria-hidden="true"
                  className="ml-4 mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--color-base-alt)]"
                >
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${width}%`,
                      backgroundColor: merchant.category_color || "#94a3b8",
                    }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </ChartCard>
  );
}
