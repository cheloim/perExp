import { useState } from "react";
import type { Loan, LoanPrepayment } from "../../types/loans";
import Dialog from "../ui/Dialog";
import QueryState from "../ui/QueryState";
import { SkeletonCard } from "../ui/Skeleton";
import { formatDateNumeric, formatLoanAmount, formatMoneyArs } from "./loanMath";

interface LoanPrepaymentsTabProps {
  loan: Loan;
  prepayments: LoanPrepayment[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onRegister: () => void;
  canRegister?: boolean;
}

const STRATEGY_LABEL: Record<string, string> = {
  reduce_installment: "Reducir cuota",
  reduce_term: "Reducir plazo",
};

export default function LoanPrepaymentsTab({
  loan,
  prepayments,
  isLoading,
  isError,
  onRetry,
  onRegister,
  canRegister = true,
}: LoanPrepaymentsTabProps) {
  const [selected, setSelected] = useState<LoanPrepayment | null>(null);
  const isUva = loan.unit === "UVA";

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">Adelantos de capital</h3>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Historial de los adelantos registrados en este crédito.
          </p>
        </div>
        <button
          type="button"
          onClick={onRegister}
          disabled={!canRegister}
          className="gnome-btn-primary-strong text-sm disabled:opacity-50"
        >
          Nuevo adelanto
        </button>
      </div>

      <QueryState
        isLoading={isLoading}
        isError={isError}
        hasData={prepayments.length > 0}
        onRetry={onRetry}
        errorMessage="No pudimos cargar los adelantos."
        skeleton={<SkeletonCard lines={6} />}
        isEmpty={prepayments.length === 0}
        emptyTitle="Sin adelantos registrados"
        emptyDescription="Cuando registres un adelanto de capital, vas a poder verlo acá con su fecha, monto y comisión."
        emptyAction={canRegister ? { label: "Registrar adelanto", onClick: onRegister } : undefined}
      >
        <div className="overflow-x-auto rounded-lg border border-[var(--border-color)]">
          <table className="w-full min-w-[680px] border-collapse text-sm">
            <caption className="sr-only">Adelantos de capital de {loan.entity}</caption>
            <thead className="bg-[var(--color-base-alt)] text-xs uppercase tracking-wider text-[var(--text-tertiary)]">
              <tr>
                <th scope="col" className="px-3 py-2 text-left font-medium">
                  Fecha
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Monto
                </th>
                {isUva && (
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Equivalente ARS
                  </th>
                )}
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Comisión
                </th>
                <th scope="col" className="px-3 py-2 text-left font-medium">
                  Estrategia
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Detalle
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-color)]">
              {prepayments.map((prepayment) => (
                <tr key={prepayment.id}>
                  <td className="whitespace-nowrap px-3 py-2">
                    {formatDateNumeric(prepayment.date)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                    {formatLoanAmount(loan, prepayment.amount)}
                  </td>
                  {isUva && (
                    <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                      {prepayment.amount_ars != null ? formatMoneyArs(prepayment.amount_ars) : "—"}
                    </td>
                  )}
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                    {formatMoneyArs(prepayment.fee)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-[var(--text-secondary)]">
                    {STRATEGY_LABEL[prepayment.strategy] ?? prepayment.strategy}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => setSelected(prepayment)}
                      aria-label={`Ver detalle del adelanto del ${formatDateNumeric(
                        prepayment.date,
                      )}`}
                      className="text-xs font-medium text-[var(--color-primary-strong)] hover:underline"
                    >
                      Ver detalle
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </QueryState>

      <Dialog
        isOpen={selected != null}
        onClose={() => setSelected(null)}
        title={
          selected ? `Adelanto del ${formatDateNumeric(selected.date)}` : "Detalle del adelanto"
        }
        description="Adelanto de capital"
        size="md"
      >
        {selected && <PrepaymentDetail loan={loan} prepayment={selected} />}
      </Dialog>
    </div>
  );
}

function PrepaymentDetail({ loan, prepayment }: { loan: Loan; prepayment: LoanPrepayment }) {
  const isUva = loan.unit === "UVA";
  const amountArs = prepayment.amount_ars;
  const total = amountArs != null ? amountArs + prepayment.fee : null;

  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
      <DetailItem label="Fecha efectiva" value={formatDateNumeric(prepayment.date)} />
      <DetailItem
        label="Estrategia"
        value={STRATEGY_LABEL[prepayment.strategy] ?? prepayment.strategy}
      />
      <DetailItem
        label="Monto aplicado a capital"
        value={formatLoanAmount(loan, prepayment.amount)}
      />
      {isUva && (
        <DetailItem
          label="Equivalente en ARS"
          value={amountArs != null ? formatMoneyArs(amountArs) : "—"}
        />
      )}
      <DetailItem label="Comisión" value={formatMoneyArs(prepayment.fee)} />
      <DetailItem label="Total desembolsado" value={total != null ? formatMoneyArs(total) : "—"} />
      {prepayment.created_at && (
        <DetailItem
          label="Registrado"
          value={formatDateNumeric(prepayment.created_at.slice(0, 10))}
        />
      )}
      {prepayment.notes && (
        <div className="col-span-2">
          <dt className="text-xs text-[var(--text-tertiary)]">Notas</dt>
          <dd className="mt-0.5 whitespace-pre-wrap text-sm text-[var(--text-primary)]">
            {prepayment.notes}
          </dd>
        </div>
      )}
    </dl>
  );
}

function DetailItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-[var(--text-tertiary)]">{label}</dt>
      <dd className="mt-0.5 font-semibold text-[var(--text-primary)] tabular-nums">{value}</dd>
    </div>
  );
}
