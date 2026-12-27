import EmptyState from "../ui/EmptyState";
import { formatDateDMYSlash, formatMoney, toUpperCase } from "../../utils/format";
import type { ScheduledSummaryData } from "./types";

interface ScheduledExpensesSectionProps {
  scheduledData: ScheduledSummaryData | undefined;
}

export default function ScheduledExpensesSection({ scheduledData }: ScheduledExpensesSectionProps) {
  return (
    <section className="card flex flex-col" aria-labelledby="dashboard-scheduled-title">
      <header className="px-4 pt-4 lg:px-5 lg:pt-5">
        <h2
          id="dashboard-scheduled-title"
          className="text-[15px] font-semibold text-[var(--text-primary)]"
        >
          Gastos programados
        </h2>
      </header>
      <div className="px-4 pb-4 pt-3 lg:px-5">
        {!scheduledData ||
        (scheduledData.installments.length === 0 && scheduledData.manual.length === 0) ? (
          <EmptyState
            icon="installments"
            title="Sin gastos programados"
            description="Los vencimientos del mes aparecerán aquí"
          />
        ) : (
          <div className="max-h-[340px] space-y-2 overflow-y-auto pr-1">
            {scheduledData.installments.map((installment) => (
              <div
                key={`inst-${installment.id}`}
                className="flex items-start justify-between rounded px-1 py-2 transition-colors hover:bg-[var(--color-base-alt)]"
              >
                <div className="flex items-center gap-2">
                  <span aria-hidden="true" className="text-base">
                    📦
                  </span>
                  <div>
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      {toUpperCase(installment.description)}
                    </p>
                    <p className="text-xs text-[var(--text-tertiary)]">
                      {formatDateDMYSlash(installment.scheduled_date)} ·{" "}
                      {installment.installment_number}/{installment.installment_total}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-semibold text-[var(--text-primary)]">
                  {formatMoney(installment.amount, installment.currency)}
                </span>
              </div>
            ))}
            {scheduledData.manual.map((manual) => (
              <div
                key={`man-${manual.id}`}
                className="flex items-start justify-between rounded px-1 py-2 transition-colors hover:bg-[var(--color-base-alt)]"
              >
                <div className="flex items-center gap-2">
                  <span aria-hidden="true" className="text-base">
                    📅
                  </span>
                  <div>
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      {toUpperCase(manual.description)}
                    </p>
                    <p className="text-xs text-[var(--text-tertiary)]">
                      {formatDateDMYSlash(manual.scheduled_date)}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-semibold text-[var(--text-primary)]">
                  {formatMoney(manual.amount, manual.currency)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
