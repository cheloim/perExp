import { useEffect, useState } from "react";
import type { Loan, LoanInstallment, LoanSchedule as LoanScheduleData } from "../../types/loans";
import Dialog from "../ui/Dialog";
import EmptyState from "../ui/EmptyState";
import Field from "../ui/Field";
import QueryState from "../ui/QueryState";
import { SkeletonCard } from "../ui/Skeleton";
import { formatDateNumeric, formatLoanAmount, formatMoneyArs, formatUvaNumber } from "./loanMath";

interface LoanScheduleProps {
  loan: Loan;
  schedule?: LoanScheduleData;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onEditNext?: (amount: number) => Promise<unknown>;
  isEditNextPending?: boolean;
  editNextError?: string | null;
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
  onEditNext,
  isEditNextPending = false,
  editNextError = null,
}: LoanScheduleProps) {
  const [showAll, setShowAll] = useState(false);
  const [selectedNumber, setSelectedNumber] = useState<number | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [editAmount, setEditAmount] = useState(0);

  useEffect(() => {
    setShowAll(false);
    setSelectedNumber(null);
    setEditOpen(false);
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
  const pendingInstallments = installments
    .filter((installment) => installment.status === "pending")
    .sort((a, b) => a.number - b.number);
  const nextPending = pendingInstallments[0];
  const firstPending = nextPending?.number ?? nextNumber;
  const editMax = loan.current_balance + (nextPending?.interest ?? 0);
  const editInvalid =
    nextPending != null && (editAmount <= nextPending.interest || editAmount > editMax + 0.01);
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
  const selectedInstallment =
    selectedNumber == null
      ? null
      : (installments.find((installment) => installment.number === selectedNumber) ?? null);
  const paidRows = installments.filter((installment) => installment.status === "paid").length;
  const hasHistoricalPaid = loan.paid_installments > paidRows;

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
        <table className="w-full min-w-[760px] border-collapse text-sm">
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
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Detalle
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
                onOpenDetail={() => setSelectedNumber(installment.number)}
                onEdit={
                  onEditNext && installment.number === nextPending?.number
                    ? () => {
                        setEditAmount(installment.amount);
                        setEditOpen(true);
                      }
                    : undefined
                }
              />
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        {hasHistoricalPaid ? (
          <p className="text-xs text-[var(--text-tertiary)]">
            Las cuotas pagadas antes de cargar el crédito no tienen detalle individual.
          </p>
        ) : (
          <span />
        )}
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
            adelanto de capital, podés bajar la cuota o acortar el plazo. Las cuotas pagadas no se
            recalculan.
          </p>
        </div>
      )}

      <Dialog
        isOpen={editOpen && nextPending != null}
        onClose={() => {
          if (!isEditNextPending) setEditOpen(false);
        }}
        title={`Editar cuota ${nextPending?.number ?? ""}`}
        description="Sólo se edita la próxima cuota; las siguientes se recalculan."
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditOpen(false)}
              disabled={isEditNextPending}
              className="gnome-btn-secondary text-sm disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                if (!onEditNext) return;
                void onEditNext(editAmount)
                  .then(() => setEditOpen(false))
                  .catch(() => {
                    /* The page renders the request error inside this dialog. */
                  });
              }}
              disabled={editInvalid || isEditNextPending || !onEditNext}
              aria-busy={isEditNextPending || undefined}
              className="gnome-btn-primary-strong text-sm disabled:opacity-50"
            >
              {isEditNextPending ? "Guardando…" : "Guardar cuota"}
            </button>
          </div>
        }
      >
        {nextPending && (
          <div className="space-y-3">
            <Field
              label={`Monto de la cuota (${loan.unit})`}
              help={`Máximo: ${formatLoanAmount(loan, editMax)} · Interés: ${formatLoanAmount(
                loan,
                nextPending.interest,
              )}.`}
              error={
                editInvalid
                  ? `El monto debe ser mayor que el interés y no superar el saldo más el interés.`
                  : undefined
              }
              required
            >
              <input
                type="number"
                min={0}
                max={editMax}
                step="0.01"
                inputMode="decimal"
                value={editAmount || ""}
                onChange={(event) => setEditAmount(Math.max(0, Number(event.target.value) || 0))}
                className="input text-right tabular-nums"
              />
            </Field>
            <p className="text-xs text-[var(--text-secondary)]">
              El interés de esta cuota no cambia. La diferencia se imputa a capital y las cuotas
              siguientes se recalculan con las mismas fechas.
            </p>
            {pendingInstallments.length === 1 && (
              <p className="text-xs text-[var(--text-tertiary)]">
                Es la última cuota: el monto debe cancelar el saldo de capital pendiente.
              </p>
            )}
            {editNextError && (
              <p role="alert" className="text-xs text-[var(--color-danger-text)]">
                {editNextError}
              </p>
            )}
          </div>
        )}
      </Dialog>

      <Dialog
        isOpen={selectedInstallment != null}
        onClose={() => setSelectedNumber(null)}
        title={`Cuota ${selectedInstallment?.number ?? ""}`}
        description="Detalle del cronograma"
        size="md"
      >
        {selectedInstallment && <InstallmentDetail loan={loan} installment={selectedInstallment} />}
      </Dialog>
    </div>
  );
}

const INSTALLMENT_STATUS_LABEL: Record<LoanInstallment["status"], string> = {
  paid: "Pagada",
  pending: "Pendiente",
  canceled: "Cancelada",
};

function InstallmentDetail({ loan, installment }: { loan: Loan; installment: LoanInstallment }) {
  const isUva = loan.unit === "UVA";
  const paid = installment.status === "paid";
  const paidAt = installment.paid_at ? formatDateNumeric(installment.paid_at.slice(0, 10)) : "—";

  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        <DetailItem label="Vencimiento" value={formatDateNumeric(installment.due_date)} />
        <DetailItem label="Estado" value={INSTALLMENT_STATUS_LABEL[installment.status]} />
        <DetailItem label="Cuota" value={formatLoanAmount(loan, installment.amount)} />
        <DetailItem label="Capital" value={formatLoanAmount(loan, installment.capital)} />
        <DetailItem label="Interés" value={formatLoanAmount(loan, installment.interest)} />
        <DetailItem label="Saldo" value={formatLoanAmount(loan, installment.balance)} />
      </dl>

      {paid && (
        <section className="rounded-lg bg-[var(--color-base-alt)] px-3 py-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
            Pago registrado
          </h3>
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <DetailItem label="Fecha de pago" value={paidAt} />
            <DetailItem
              label="Monto pagado"
              value={
                installment.paid_amount != null
                  ? formatLoanAmount(loan, installment.paid_amount)
                  : "—"
              }
            />
            {isUva && (
              <DetailItem
                label="Monto pagado en ARS"
                value={
                  installment.paid_amount_ars != null
                    ? formatMoneyArs(installment.paid_amount_ars)
                    : "—"
                }
              />
            )}
          </dl>
        </section>
      )}
    </div>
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

function ScheduleRow({
  installment,
  isUva,
  isNext,
  referenceUva,
  nextNumber,
  onOpenDetail,
  onEdit,
}: {
  installment: LoanInstallment;
  isUva: boolean;
  isNext: boolean;
  referenceUva: number | null;
  nextNumber: number;
  onOpenDetail: () => void;
  onEdit?: () => void;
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
      <td className="whitespace-nowrap px-3 py-2 text-right">
        <div className="flex items-center justify-end gap-2">
          {onEdit && (
            <button
              type="button"
              onClick={onEdit}
              aria-label={`Editar la cuota ${installment.number}`}
              className="text-xs font-medium text-[var(--color-primary-strong)] hover:underline"
            >
              Editar
            </button>
          )}
          <button
            type="button"
            onClick={onOpenDetail}
            aria-label={`Ver detalle de la cuota ${installment.number}`}
            className="text-xs font-medium text-[var(--color-primary-strong)] hover:underline"
          >
            Ver detalle
          </button>
        </div>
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
