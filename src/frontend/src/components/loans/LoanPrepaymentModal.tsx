import { useEffect, useMemo, useState } from "react";
import type { Loan, LoanInstallment, LoanPrepaymentCreate } from "../../types/loans";
import DateInput from "../ui/DateInput";
import Dialog from "../ui/Dialog";
import Field from "../ui/Field";
import {
  formatDateNumeric,
  formatDateShort,
  formatLoanAmount,
  formatMoneyArs,
  formatPercent,
  localTodayISO,
  prepaymentFeeInfo,
  simulateAutoPrepayment,
} from "./loanMath";

interface LoanPrepaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  loan: Loan;
  futureInterest: number;
  nextInstallment?: LoanInstallment;
  followingInstallment?: LoanInstallment;
  onConfirm: (data: LoanPrepaymentCreate) => Promise<unknown>;
  isPending: boolean;
  error?: string | null;
  todayISO?: string;
}

const FOCUS_RING =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary-strong)]";

/**
 * Minimal capital-advance form.
 *
 * There is only one operation: impute capital. The coupon is kept and the term
 * is shortened; the next affected coupon is shown so the interest reduction is
 * visible even when the advance lands on or after the next due date.
 */
export default function LoanPrepaymentModal({
  isOpen,
  onClose,
  loan,
  futureInterest,
  nextInstallment,
  followingInstallment,
  onConfirm,
  isPending,
  error = null,
  todayISO = localTodayISO(),
}: LoanPrepaymentModalProps) {
  const isUvaLoan = loan.unit === "UVA";
  const amountArsBalance =
    loan.current_balance_ars ?? (loan.uva_value ? loan.current_balance * loan.uva_value : null);
  const defaultArs = isUvaLoan
    ? Math.min(5_000_000, amountArsBalance ?? 5_000_000)
    : Math.min(500_000, loan.current_balance * 0.2);
  const [simUnit, setSimUnit] = useState<"ARS" | "UVA">("ARS");
  const [amount, setAmount] = useState(Math.max(1, Math.round(defaultArs)));
  const [prepaymentDate, setPrepaymentDate] = useState(todayISO);

  useEffect(() => {
    if (!isOpen) return;
    setSimUnit("ARS");
    setAmount(Math.max(1, Math.round(defaultArs)));
    setPrepaymentDate(todayISO);
  }, [isOpen, loan.id, todayISO]); // eslint-disable-line react-hooks/exhaustive-deps

  const maxAmount = useMemo(() => {
    if (simUnit === "UVA") return Math.max(1, Math.round(loan.current_balance));
    if (isUvaLoan) return Math.max(1, Math.round(amountArsBalance ?? loan.current_balance));
    return Math.max(1, Math.round(loan.current_balance));
  }, [simUnit, loan, amountArsBalance, isUvaLoan]);

  const clampedAmount = Math.max(0, Math.min(amount, maxAmount));
  const uvaValue = loan.uva_value;
  const amountInLoanUnit = isUvaLoan
    ? simUnit === "UVA"
      ? clampedAmount
      : clampedAmount / (uvaValue ?? 1)
    : clampedAmount;
  const projection = simulateAutoPrepayment(
    loan,
    amountInLoanUnit,
    prepaymentDate,
    nextInstallment,
    futureInterest,
    followingInstallment,
  );
  const invalidDate = !prepaymentDate;
  const feeInfo = prepaymentFeeInfo(loan, amountInLoanUnit, uvaValue, prepaymentDate);
  const canSimulateUva = isUvaLoan && Boolean(uvaValue);
  const totalArs =
    feeInfo.amountArs != null && feeInfo.fee != null ? feeInfo.amountArs + feeInfo.fee : null;
  const invalid = !projection.canceled && amountInLoanUnit > loan.current_balance + 0.01;
  const canConfirm =
    clampedAmount > 0 && !invalid && !invalidDate && feeInfo.fee != null && !isPending;
  const feeRateLabel =
    Math.abs(loan.fee_rate - 0.0363) < 0.00005 ? "3% + IVA" : formatPercent(loan.fee_rate * 100);
  const quickAmounts =
    simUnit === "UVA"
      ? [100, 250, 500]
      : isUvaLoan
        ? [1_000_000, 3_000_000, 5_000_000]
        : [100_000, 250_000, 500_000];

  const changeUnit = (next: "ARS" | "UVA") => {
    if (next === simUnit) return;
    if (next === "UVA" && !canSimulateUva) return;
    if (next === "UVA") {
      setAmount(Math.max(1, Math.round(clampedAmount / (uvaValue ?? 1))));
    } else {
      setAmount(Math.max(1, Math.round(clampedAmount * (uvaValue ?? 1))));
    }
    setSimUnit(next);
  };

  const close = () => {
    if (!isPending) onClose();
  };

  return (
    <Dialog
      isOpen={isOpen}
      onClose={close}
      title="Nuevo adelanto de capital"
      description="Se imputa 100% a capital. Si el monto anula una cuota, se reduce el plazo; si no, baja la cuota."
      size="lg"
      footer={
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={close}
            disabled={isPending}
            className={`gnome-btn-secondary text-sm disabled:opacity-50 ${FOCUS_RING}`}
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => {
              void onConfirm({
                amount: clampedAmount,
                unit: simUnit,
                date: prepaymentDate,
              })
                .then(onClose)
                .catch(() => {
                  /* The parent renders the request error. */
                });
            }}
            disabled={!canConfirm}
            aria-busy={isPending || undefined}
            className={`gnome-btn-primary-strong text-sm disabled:opacity-50 ${FOCUS_RING}`}
          >
            {isPending ? "Confirmando…" : "Confirmar adelanto"}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div>
          <div className="mb-1 flex items-center justify-between gap-3">
            <label
              htmlFor="loan-prepay-amount"
              className="block text-sm font-medium text-[var(--text-primary)]"
            >
              Monto a adelantar
            </label>
            {isUvaLoan && (
              <div
                role="group"
                aria-label="Unidad del adelanto"
                className="inline-flex rounded-lg border border-[var(--border-color)] bg-[var(--color-base-alt)] p-0.5"
              >
                {(["ARS", "UVA"] as const).map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    aria-pressed={simUnit === unit}
                    disabled={unit === "UVA" && !canSimulateUva}
                    onClick={() => changeUnit(unit)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS_RING} ${
                      simUnit === unit
                        ? "bg-[var(--color-surface)] text-[var(--text-primary)] shadow-sm"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    {unit}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <input
              id="loan-prepay-amount"
              type="number"
              min={0}
              max={maxAmount}
              step={simUnit === "UVA" ? 1 : 10_000}
              inputMode="decimal"
              value={clampedAmount}
              onChange={(event) => setAmount(Math.max(0, Number(event.target.value) || 0))}
              aria-describedby="loan-prepay-conversion"
              className="input text-right tabular-nums"
            />
            <span className="text-xs font-semibold text-[var(--text-secondary)]">{simUnit}</span>
          </div>
          <p id="loan-prepay-conversion" className="mt-1 text-xs text-[var(--text-secondary)]">
            {isUvaLoan
              ? `Equivale a ${formatLoanAmount(loan, amountInLoanUnit)}${
                  uvaValue ? ` · ${formatMoneyArs(amountInLoanUnit * uvaValue)}` : ""
                }`
              : `Equivale a ${formatMoneyArs(amountInLoanUnit)}`}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {quickAmounts.map((quick) => (
              <button
                key={quick}
                type="button"
                onClick={() => setAmount(Math.min(quick, maxAmount))}
                className={`rounded-full border border-[var(--border-color)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--color-base-alt)] ${FOCUS_RING}`}
              >
                {simUnit === "UVA" ? `${quick.toLocaleString("es-AR")} UVA` : formatMoneyArs(quick)}
              </button>
            ))}
          </div>
        </div>

        <div className="max-w-xs">
          <Field
            label="Fecha del adelanto"
            help="Formato dd/mm/yyyy."
            error={invalidDate ? "Ingresá la fecha del adelanto." : undefined}
            required
          >
            <DateInput value={prepaymentDate} onChange={setPrepaymentDate} />
          </Field>
        </div>

        <div aria-live="polite" className="rounded-lg border border-[var(--border-color)] p-3">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[var(--color-primary)]/10 px-2 py-0.5 text-xs font-semibold text-[var(--color-primary-strong)]">
              {projection.canceled
                ? "Cancelación total"
                : projection.strategy === "reduce_term"
                  ? "Reducir plazo"
                  : "Bajar cuota"}
            </span>
            {projection.canceled ? (
              <span className="rounded-full bg-[var(--color-success)]/10 px-2 py-0.5 text-xs font-semibold text-[var(--color-success-text)]">
                Crédito cancelado
              </span>
            ) : projection.termReduction > 0 ? (
              <span className="rounded-full bg-[var(--color-success)]/10 px-2 py-0.5 text-xs font-semibold text-[var(--color-success-text)]">
                {projection.termReduction} cuotas anuladas
              </span>
            ) : null}
          </div>
          {projection.canceled ? (
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Cancelación total: el saldo queda en 0 y se cancelan las cuotas restantes.
            </p>
          ) : (
            <>
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Impacto en la cuota {projection.affectedNumber ?? "siguiente"} ·{" "}
                {formatDateNumeric(projection.affectedDate)}
              </p>
              <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-md bg-[var(--color-base-alt)] px-2.5 py-2">
                  <dt className="text-[var(--text-tertiary)]">Interés actual</dt>
                  <dd className="mt-0.5 font-bold text-[var(--text-primary)] tabular-nums">
                    {formatLoanAmount(loan, projection.affectedCurrentInterest)}
                  </dd>
                </div>
                <div className="rounded-md bg-[var(--color-base-alt)] px-2.5 py-2">
                  <dt className="text-[var(--text-tertiary)]">Interés nuevo</dt>
                  <dd className="mt-0.5 font-bold text-[var(--color-success-text)] tabular-nums">
                    {formatLoanAmount(loan, projection.affectedNewInterest)}
                  </dd>
                </div>
              </dl>
              {projection.onOrAfterDueDate && nextInstallment && (
                <p className="mt-2 text-xs text-[var(--text-secondary)]">
                  La cuota {nextInstallment.number} del{" "}
                  {formatDateNumeric(nextInstallment.due_date)} ya venció y no se modifica; el
                  impacto empieza en la cuota {projection.affectedNumber ?? "siguiente"}.
                </p>
              )}
              <p className="mt-2 text-xs text-[var(--text-secondary)]">
                {projection.termReduction > 0
                  ? `Se eliminan ${projection.termReduction} cuotas; la última queda en ${formatDateShort(
                      projection.newEndDate,
                    )}.`
                  : `Se mantiene la cuota y el crédito termina el ${formatDateShort(
                      projection.newEndDate,
                    )}.`}{" "}
                Saldo después: {formatLoanAmount(loan, projection.newBalance)}.
              </p>
            </>
          )}
        </div>

        <div className="space-y-2 border-t border-[var(--border-color)] pt-3 text-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[var(--text-primary)]">Comisión por adelanto de capital</p>
              <p className="text-xs text-[var(--text-tertiary)]">
                {feeInfo.exempt
                  ? `Exenta desde ${formatDateShort(feeInfo.exemptDate)}`
                  : `Sobre el adelanto · umbral: cuota ${feeInfo.thresholdInstallments}`}
              </p>
            </div>
            <strong
              className={
                feeInfo.exempt ? "text-[var(--color-success-text)]" : "text-[var(--text-primary)]"
              }
            >
              {feeInfo.fee == null
                ? "Sin UVA"
                : feeInfo.exempt
                  ? "Exenta"
                  : formatMoneyArs(feeInfo.fee)}
            </strong>
          </div>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[var(--text-primary)]">Total a desembolsar</p>
              <p className="text-xs text-[var(--text-tertiary)]">Adelanto + comisión estimada</p>
            </div>
            <strong className="text-[var(--text-primary)]">
              {totalArs == null ? "—" : formatMoneyArs(totalArs)}
            </strong>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            {feeInfo.exempt
              ? `Comisión exenta: pasaste el umbral de la cuota ${feeInfo.thresholdInstallments} (${formatDateShort(
                  feeInfo.exemptDate,
                )}).`
              : `Comisión ${feeRateLabel}. Se exime el ${formatDateShort(
                  feeInfo.exemptDate,
                )} (mayor entre la cuota ${feeInfo.thresholdInstallments} y 180 días).`}
          </p>
        </div>

        {invalid && (
          <p role="alert" className="text-xs text-[var(--color-danger-text)]">
            El adelanto no puede superar el saldo remanente.
          </p>
        )}
        {feeInfo.fee == null && (
          <p role="alert" className="text-xs text-[var(--color-danger-text)]">
            No hay valor UVA disponible para estimar la comisión en pesos.
          </p>
        )}
        {error && (
          <p role="alert" className="text-xs text-[var(--color-danger-text)]">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
