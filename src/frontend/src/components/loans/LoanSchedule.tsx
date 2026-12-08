import { useEffect, useState } from "react";
import type { Loan, LoanInstallment, LoanSchedule as LoanScheduleData } from "../../types/loans";
import EmptyState from "../ui/EmptyState";
import QueryState from "../ui/QueryState";
import { SkeletonCard } from "../ui/Skeleton";
import { formatDateNumeric, formatMoneyArs, formatUvaNumber } from "./loanMath";

interface LoanScheduleProps {
  loan: Loan;
  schedule?: LoanScheduleData;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}

/**
 * Installments table.
 *
 * The backend already values every installment in the loan unit; this view
 * never recalculates the past. For UVA, ARS estimates and the UVA reference are
 * restricted to the next five pending installments, as agreed in the spec.
 */
export default function LoanSchedule({
  loan,
  schedule,
  isLoading,
  isError,
  onRetry,
}: LoanScheduleProps) {
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    setShowAll(false);
  }, [loan.id]);

  if (isLoading && !schedule) {
    return (
      <QueryState isLoading skeleton={<SkeletonCard lines={8} />}>
        <></>
      </QueryState>
    );
  }

  if (isError && !schedule) {
    return (
      <QueryState
        isError
        hasData={false}
        onRetry={onRetry}
        errorMessage="No pudimos cargar el cronograma."
      >
        <></>
      </QueryState>
    );
  }

  const installments = schedule?.installments ?? [];
  if (installments.length === 0) {
    return (
      <EmptyState
        title="Sin cuotas pendientes"
        description="El crédito no tiene cuotas futuras generadas."
      />
    );
  }

  const isUva = loan.unit === "UVA";
  const nextNumber = loan.paid_installments + 1;
  const firstPending =
    installments.find((installment) => installment.status !== "paid")?.number ?? nextNumber;
  const windowStart = Math.max(1, loan.paid_installments - 2);
  const windowEnd = loan.paid_installments + 13;
  const rows = showAll
    ? installments
    : installments.filter(
        (installment) => installment.number >= windowStart && installment.number <= windowEnd,
      );
  const rangeStart = rows[0]?.number ?? nextNumber;
  const rangeEnd = rows[rows.length - 1]?.number ?? Math.min(windowEnd, loan.term_total);
  const referenceUva = schedule?.uva_value ?? loan.uva_value;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[var(--text-secondary)]">
          Cuotas {rangeStart} a {rangeEnd} de {loan.term_total} · {loan.paid_installments} pagadas
        </p>
        <div className="flex flex-wrap items-center gap-3" aria-label="Referencias">
          <LegendDot className="bg-[var(--text-tertiary)]" label="Pagada" />
          <LegendDot className="bg-[var(--color-primary)]" label="Próxima" />
          {isUva && <LegendDot className="bg-[var(--color-warning)]" label="Estimada (5 cuotas)" />}
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-[var(--border-color)]">
        <table className="w-full min-w-[680px] border-collapse text-sm">
          <caption className="sr-only">
            Cronograma de cuotas de {loan.entity} ({loan.unit})
          </caption>
          <thead className="bg-[var(--color-base-alt)] text-xs uppercase tracking-wider text-[var(--text-tertiary)]">
            <tr>
              <th scope="col" className="px-3 py-2 text-left font-medium">
                #
              </th>
              <th scope="col" className="px-3 py-2 text-left font-medium">
                Vencimiento
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Cuota {loan.unit}
              </th>
              {isUva && (
                <>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    UVA REF.
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Cuota ARS est.
                  </th>
                </>
              )}
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Capital
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Interés
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Saldo {loan.unit}
              </th>
              <th scope="col" className="px-3 py-2 text-left font-medium">
                Estado
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-color)]">
            {rows.map((installment) => (
              <ScheduleRow
                key={installment.id}
                installment={installment}
                isUva={isUva}
                isNext={installment.number === firstPending}
                referenceUva={referenceUva}
                nextNumber={nextNumber}
              />
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-2 flex justify-end">
        <button
          type="button"
          onClick={() => setShowAll((current) => !current)}
          className="text-xs font-medium text-[var(--color-primary-strong)] hover:underline"
        >
          {showAll ? "Ver sólo el tramo cercano" : "Ver todas las cuotas"}
        </button>
      </div>

      {isUva ? (
        <div className="mt-3 flex gap-2 rounded-lg border border-[var(--color-primary)]/20 bg-[var(--color-primary)]/5 px-3 py-2 text-xs text-[var(--text-secondary)]">
          <span aria-hidden="true" className="mt-0.5 text-[var(--color-primary-strong)]">
            ⓘ
          </span>
          <p>
            <strong className="text-[var(--text-primary)]">
              Las cuotas en pesos son estimadas.
            </strong>{" "}
            {referenceUva
              ? `Se calculan con la UVA del ${
                  schedule?.uva_date ? formatDateNumeric(schedule.uva_date) : "último valor"
                } (${formatMoneyArs(referenceUva)}). `
              : "No hay valor UVA disponible; los importes en pesos no se pueden estimar. "}
            El importe definitivo lo informa el banco al vencimiento; por eso sólo mostramos las
            próximas 5 cuotas en ARS.
          </p>
        </div>
      ) : (
        <div className="mt-3 flex gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--color-base-alt)] px-3 py-2 text-xs text-[var(--text-secondary)]">
          <span aria-hidden="true" className="mt-0.5 text-[var(--color-primary-strong)]">
            ⓘ
          </span>
          <p>
            <strong className="text-[var(--text-primary)]">Cuota fija en pesos.</strong> Si hacés un
            adelanto de capital, se recalcula la cuota futura y se mantiene el plazo. Las cuotas
            pagadas no se recalculan.
          </p>
        </div>
      )}
    </div>
  );
}

function ScheduleRow({
  installment,
  isUva,
  isNext,
  referenceUva,
  nextNumber,
}: {
  installment: LoanInstallment;
  isUva: boolean;
  isNext: boolean;
  referenceUva: number | null;
  nextNumber: number;
}) {
  const paid = installment.status === "paid";
  const estimated =
    isUva && !paid && installment.number >= nextNumber && installment.number <= nextNumber + 4;
  const rowClass = paid
    ? "text-[var(--text-tertiary)]"
    : isNext
      ? "bg-[var(--color-primary)]/5"
      : estimated
        ? "bg-[var(--color-warning)]/5"
        : "";
  const arsEstimate =
    estimated && installment.amount_ars != null
      ? formatMoneyArs(installment.amount_ars)
      : estimated && referenceUva
        ? formatMoneyArs(installment.amount * referenceUva)
        : null;

  return (
    <tr className={rowClass}>
      <th scope="row" className="px-3 py-2 text-left font-medium tabular-nums">
        {installment.number}
      </th>
      <td className="whitespace-nowrap px-3 py-2">{formatDateNumeric(installment.due_date)}</td>
      <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
        {isUva ? formatUvaNumber(installment.amount) : formatMoneyArs(installment.amount)}
      </td>
      {isUva && (
        <>
          <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
            {estimated && referenceUva ? formatMoneyArs(referenceUva) : "—"}
          </td>
          <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
            {arsEstimate ?? "—"}
          </td>
        </>
      )}
      <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
        {isUva ? formatUvaNumber(installment.capital) : formatMoneyArs(installment.capital)}
      </td>
      <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
        {isUva ? formatUvaNumber(installment.interest) : formatMoneyArs(installment.interest)}
      </td>
      <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
        {isUva ? formatUvaNumber(installment.balance) : formatMoneyArs(installment.balance)}
      </td>
      <td className="whitespace-nowrap px-3 py-2">
        <StatusBadge paid={paid} next={isNext && !paid} />
      </td>
    </tr>
  );
}

function StatusBadge({ paid, next }: { paid: boolean; next: boolean }) {
  const label = paid ? "Pagada" : next ? "Próxima" : "Proyectada";
  const classes = paid
    ? "bg-[var(--color-base-alt)] text-[var(--text-secondary)]"
    : next
      ? "bg-[var(--color-primary)]/10 text-[var(--color-primary-strong)]"
      : "bg-[var(--color-base-alt)] text-[var(--text-tertiary)]";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${classes}`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${
          paid
            ? "bg-[var(--text-tertiary)]"
            : next
              ? "bg-[var(--color-primary)]"
              : "bg-[var(--text-tertiary)]"
        }`}
      />
      {label}
    </span>
  );
}

function LegendDot({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-tertiary)]">
      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${className}`} />
      {label}
    </span>
  );
}
