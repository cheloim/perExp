import { useEffect, useMemo, useState } from "react";
import type { Loan, LoanPrepaymentCreate } from "../../types/loans";
import {
  formatDateShort,
  formatLoanAmount,
  formatMoneyArs,
  formatPercent,
  localTodayISO,
  prepaymentFeeInfo,
  simulateAutoPrepayment,
} from "./loanMath";

interface LoanPrepaymentProps {
  loan: Loan;
  futureInterest: number;
  onConfirm: (data: LoanPrepaymentCreate) => Promise<unknown>;
  isPending: boolean;
  error?: string | null;
  onBack?: () => void;
  todayISO?: string;
}

const FOCUS_RING =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary-strong)]";

/**
 * Prepayment simulator for rule B: the term stays, the installment goes down.
 *
 * The fee estimate uses the same threshold as the backend (the later of 25% of
 * the term and 180 days). A UVA loan can be simulated in UVAs or in ARS.
 */
export default function LoanPrepayment({
  loan,
  futureInterest,
  onConfirm,
  isPending,
  error = null,
  onBack,
  todayISO = localTodayISO(),
}: LoanPrepaymentProps) {
  const isUvaLoan = loan.unit === "UVA";
  const amountArsBalance =
    loan.current_balance_ars ?? (loan.uva_value ? loan.current_balance * loan.uva_value : null);
  const defaultArs = isUvaLoan
    ? Math.min(5_000_000, amountArsBalance ?? 5_000_000)
    : Math.min(500_000, loan.current_balance * 0.2);
  const [simUnit, setSimUnit] = useState<"ARS" | "UVA">("ARS");
  const [amount, setAmount] = useState(Math.max(1, Math.round(defaultArs)));

  useEffect(() => {
    setSimUnit("ARS");
    setAmount(Math.max(1, Math.round(defaultArs)));
  }, [loan.id]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const newBalance = Math.max(0, loan.current_balance - amountInLoanUnit);
  const canceled = newBalance <= 0.01;
  const auto = simulateAutoPrepayment(loan, newBalance);
  const newPayment = auto.newPayment;
  const newInterest = auto.newInterest;
  const savings = Math.max(0, futureInterest - newInterest);
  const feeInfo = prepaymentFeeInfo(loan, amountInLoanUnit, uvaValue, todayISO);
  const canSimulateUva = isUvaLoan && Boolean(uvaValue);
  const totalArs =
    feeInfo.amountArs != null && feeInfo.fee != null ? feeInfo.amountArs + feeInfo.fee : null;
  const invalid = !canceled && amountInLoanUnit > loan.current_balance + 0.01;
  const canConfirm = clampedAmount > 0 && !invalid && feeInfo.fee != null && !isPending;
  const feeRateLabel =
    Math.abs(loan.fee_rate - 0.0363) < 0.00005 ? "3% + IVA" : formatPercent(loan.fee_rate * 100);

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

  const quickAmounts =
    simUnit === "UVA"
      ? [100, 250, 500]
      : isUvaLoan
        ? [1_000_000, 3_000_000, 5_000_000]
        : [100_000, 250_000, 500_000];

  return (
    <div>
      <div className="grid gap-5 lg:grid-cols-2">
        <div>
          <label
            htmlFor="loan-prepay-amount"
            className="mb-1 block text-sm font-medium text-[var(--text-primary)]"
          >
            Monto a adelantar
          </label>
          <div
            role="group"
            aria-label="Unidad del adelanto"
            className="mb-2 inline-flex rounded-lg border border-[var(--border-color)] bg-[var(--color-base-alt)] p-0.5"
          >
            {(["ARS", "UVA"] as const).map((unit) => (
              <button
                key={unit}
                type="button"
                aria-pressed={simUnit === unit}
                disabled={unit === "UVA" && !canSimulateUva}
                onClick={() => changeUnit(unit)}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS_RING} ${
                  simUnit === unit
                    ? "bg-[var(--color-surface)] text-[var(--text-primary)] shadow-sm"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                {unit}
              </button>
            ))}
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

          <input
            type="range"
            min={0}
            max={maxAmount}
            step={simUnit === "UVA" ? 1 : 10_000}
            value={clampedAmount}
            aria-label="Ajustar monto a adelantar"
            onChange={(event) => setAmount(Math.max(0, Number(event.target.value) || 0))}
            className="mt-3 w-full accent-[var(--color-primary-strong)]"
          />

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

          <p className="mt-3 text-xs text-[var(--text-tertiary)]">
            Se imputa 100% a capital. La comisión se estima según contrato. El sistema elige: si el
            monto anula al menos una cuota, reduce el plazo; si no, baja la cuota. Si la cuota
            calculada llega a 0, se eliminan las cuotas restantes.
          </p>
          <p className="mt-2 text-xs text-[var(--text-secondary)]">
            {feeInfo.exempt
              ? `Comisión exenta: pasaste el umbral de la cuota ${feeInfo.thresholdInstallments} (${formatDateShort(
                  feeInfo.exemptDate,
                )}).`
              : `Comisión ${feeRateLabel}. Se exime el ${formatDateShort(
                  feeInfo.exemptDate,
                )} (mayor entre la cuota ${feeInfo.thresholdInstallments} y 180 días).`}
          </p>
        </div>

        <div aria-live="polite" className="rounded-xl border border-[var(--border-color)] p-4">
          <div className="flex flex-wrap gap-1.5">
            <span className="rounded-full bg-[var(--color-primary)]/10 px-2 py-0.5 text-xs font-semibold text-[var(--color-primary-strong)]">
              {canceled
                ? "Cancelación total"
                : auto.strategy === "reduce_term"
                  ? "Reducir plazo"
                  : "Bajar cuota"}
            </span>
            <span className="rounded-full bg-[var(--color-success)]/10 px-2 py-0.5 text-xs font-semibold text-[var(--color-success-text)]">
              {canceled
                ? "Crédito cancelado"
                : auto.strategy === "reduce_term"
                  ? `${auto.annulled} cuota${auto.annulled === 1 ? "" : "s"} anulada${auto.annulled === 1 ? "" : "s"}`
                  : "Cuota más baja"}
            </span>
            <span className="rounded-full bg-[var(--color-base-alt)] px-2 py-0.5 text-xs font-semibold text-[var(--text-secondary)]">
              {canceled ? "0 cuotas" : `${auto.remainingAfter} cuotas`}
            </span>
          </div>
          <p className="mt-2 text-xs text-[var(--text-secondary)]">
            {canceled
              ? "Cancelación total: no quedan cuotas pendientes."
              : auto.strategy === "reduce_term"
                ? `El sistema elige reducir plazo porque el adelanto anula ${auto.annulled} cuota${auto.annulled === 1 ? "" : "s"}.`
                : "El sistema mantiene el plazo y baja la cuota porque el monto no alcanza para anular una cuota."}
          </p>

          <div className="mt-4 flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                Cuota actual
              </p>
              <p className="mt-1 text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                {formatLoanAmount(loan, loan.payment)}
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                {isUvaLoan && uvaValue
                  ? `${formatMoneyArs(loan.payment * uvaValue)} estimado`
                  : "Cuota fija"}
              </p>
            </div>
            <span aria-hidden="true" className="text-[var(--text-tertiary)]">
              →
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                Cuota nueva
              </p>
              <p className="mt-1 text-sm font-bold text-[var(--color-success-text)] tabular-nums">
                {formatLoanAmount(loan, newPayment)}
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                {isUvaLoan && uvaValue
                  ? `${formatMoneyArs(newPayment * uvaValue)} estimado · ${
                      auto.strategy === "reduce_term" ? "termina antes" : "misma fecha"
                    }`
                  : auto.strategy === "reduce_term"
                    ? "Termina antes"
                    : "Misma fecha de fin"}
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-2">
            <div className="flex items-center gap-2">
              <span className="w-12 text-xs text-[var(--text-tertiary)]">Actual</span>
              <progress
                className="loan-progress flex-1"
                value={Math.max(loan.payment, 0.01)}
                max={Math.max(loan.payment, 0.01)}
                aria-label="Cuota actual"
              />
              <span className="w-24 text-right text-xs text-[var(--text-secondary)] tabular-nums">
                {formatLoanAmount(loan, loan.payment)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-12 text-xs text-[var(--text-tertiary)]">Nueva</span>
              <progress
                className="loan-progress flex-1"
                value={Math.max(newPayment, 0.01)}
                max={Math.max(loan.payment, 0.01)}
                aria-label="Cuota nueva"
              />
              <span className="w-24 text-right text-xs text-[var(--text-secondary)] tabular-nums">
                {formatLoanAmount(loan, newPayment)}
              </span>
            </div>
          </div>

          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            <MiniStat
              label="Plazo"
              value={canceled ? "0 cuotas" : `${auto.remainingAfter} cuotas`}
              detail={
                canceled
                  ? "crédito cancelado"
                  : auto.strategy === "reduce_term"
                    ? `${auto.annulled} anuladas`
                    : "sin cambios"
              }
            />
            <MiniStat
              label="Saldo después"
              value={formatLoanAmount(loan, newBalance)}
              detail={
                isUvaLoan && uvaValue ? formatMoneyArs(newBalance * uvaValue) : "Capital remanente"
              }
            />
            <MiniStat
              label="Ahorro de intereses"
              value={formatLoanAmount(loan, savings)}
              detail={
                isUvaLoan && uvaValue ? formatMoneyArs(savings * uvaValue) : "Intereses futuros"
              }
            />
          </div>

          <div className="mt-4 space-y-2 border-t border-[var(--border-color)] pt-3 text-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[var(--text-primary)]">Comisión de precancelación</p>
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
          </div>

          {invalid && (
            <p role="alert" className="mt-2 text-xs text-[var(--color-danger-text)]">
              El adelanto no puede superar el saldo remanente.
            </p>
          )}
          {feeInfo.fee == null && (
            <p role="alert" className="mt-2 text-xs text-[var(--color-danger-text)]">
              No hay valor UVA disponible para estimar la comisión en pesos.
            </p>
          )}
          {error && (
            <p role="alert" className="mt-2 text-xs text-[var(--color-danger-text)]">
              {error}
            </p>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className={`gnome-btn-secondary text-sm ${FOCUS_RING}`}
          >
            Volver al cronograma
          </button>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={() => {
            void onConfirm({
              amount: clampedAmount,
              unit: simUnit,
              date: todayISO,
            }).catch(() => {
              /* The page renders the request error below. */
            });
          }}
          disabled={!canConfirm}
          aria-busy={isPending || undefined}
          className={`gnome-btn-primary-strong text-sm disabled:opacity-50 ${FOCUS_RING}`}
        >
          {isPending ? "Confirmando…" : "Confirmar adelanto"}
        </button>
      </div>

      <div className="mt-4 flex gap-2 rounded-lg border border-[var(--color-warning)]/30 bg-[var(--color-warning)]/10 px-3 py-2 text-xs text-[var(--text-secondary)]">
        <span aria-hidden="true" className="mt-0.5 text-[var(--color-warning-text)]">
          ⓘ
        </span>
        <p>
          <strong className="text-[var(--text-primary)]">Estrategia automática:</strong> si el
          adelanto anula al menos una cuota completa, se reduce el plazo; si no, se mantiene el
          plazo y baja la cuota.{" "}
          {isUvaLoan ? "En UVA, se trabaja en UVAs y se muestra el ARS estimado. " : ""}
          Cuando la cuota calculada llega a 0, el crédito queda cancelado.
        </p>
      </div>
    </div>
  );
}

function MiniStat({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="rounded-lg bg-[var(--color-base-alt)] px-2.5 py-2">
      <p className="text-xs text-[var(--text-tertiary)]">{label}</p>
      <p className="mt-0.5 text-xs font-bold text-[var(--text-primary)] tabular-nums">{value}</p>
      <p className="text-xs text-[var(--text-secondary)]">{detail}</p>
    </div>
  );
}
