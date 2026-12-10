import { useEffect, useMemo, useState } from "react";
import type {
  Loan,
  LoanInstallment,
  LoanPrepaymentCreate,
  LoanPrepaymentStrategy,
} from "../../types/loans";
import DateInput from "../ui/DateInput";
import Field from "../ui/Field";
import {
  formatDateShort,
  formatLoanAmount,
  formatMoneyArs,
  formatPercent,
  localTodayISO,
  prepaymentFeeInfo,
  simulatePrepayment,
} from "./loanMath";

interface LoanPrepaymentProps {
  loan: Loan;
  futureInterest: number;
  nextInstallment?: LoanInstallment;
  onConfirm: (data: LoanPrepaymentCreate) => Promise<unknown>;
  isPending: boolean;
  error?: string | null;
  onBack?: () => void;
  todayISO?: string;
}

const FOCUS_RING =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary-strong)]";

/**
 * Adelanto de capital simulator for rule B: the term stays, the installment
 * goes down. The next coupon is prorated between the old and new balance from
 * the selected advance date. A UVA loan can be simulated in UVAs or in ARS.
 */
export default function LoanPrepayment({
  loan,
  futureInterest,
  nextInstallment,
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
  const [prepaymentDate, setPrepaymentDate] = useState(todayISO);
  const [strategy, setStrategy] = useState<LoanPrepaymentStrategy>("reduce_term");

  useEffect(() => {
    setSimUnit("ARS");
    setAmount(Math.max(1, Math.round(defaultArs)));
    setPrepaymentDate(todayISO);
    setStrategy("reduce_term");
  }, [loan.id, todayISO]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const projection = simulatePrepayment(
    loan,
    amountInLoanUnit,
    prepaymentDate,
    nextInstallment,
    futureInterest,
    strategy,
  );
  const newBalance = projection.newBalance;
  const canceled = projection.canceled;
  const newPayment = projection.newAmount;
  const savings = projection.savings;
  const lowersNextCoupon = projection.newAmount < projection.currentAmount - 0.01;
  const invalidDate = !prepaymentDate;
  const feeInfo = prepaymentFeeInfo(loan, amountInLoanUnit, uvaValue, prepaymentDate);
  const canSimulateUva = isUvaLoan && Boolean(uvaValue);
  const totalArs =
    feeInfo.amountArs != null && feeInfo.fee != null ? feeInfo.amountArs + feeInfo.fee : null;
  const invalid = !canceled && amountInLoanUnit > loan.current_balance + 0.01;
  const canConfirm =
    clampedAmount > 0 && !invalid && !invalidDate && feeInfo.fee != null && !isPending;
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

          <div className="mt-4">
            <p className="mb-1 text-sm font-medium text-[var(--text-primary)]">Estrategia</p>
            <div
              role="group"
              aria-label="Estrategia del adelanto"
              className="inline-flex rounded-lg border border-[var(--border-color)] bg-[var(--color-base-alt)] p-0.5"
            >
              {(
                [
                  ["reduce_term", "Reducir plazo"],
                  ["reduce_installment", "Reducir cuota"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={strategy === value}
                  onClick={() => setStrategy(value)}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                    strategy === value
                      ? "bg-[var(--color-surface)] text-[var(--text-primary)] shadow-sm"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {strategy === "reduce_term"
                ? "Mantenés la cuota y el crédito termina antes. Si el adelanto elimina cuotas enteras, se quitan del cronograma."
                : "Mantenés el plazo y baja el valor de las cuotas futuras."}
            </p>
          </div>

          <div className="mt-4 max-w-xs">
            <Field
              label="Fecha del adelanto"
              help="Formato dd/mm/yyyy."
              error={invalidDate ? "Ingresá la fecha del adelanto." : undefined}
              required
            >
              <DateInput value={prepaymentDate} onChange={setPrepaymentDate} />
            </Field>
          </div>
          {!invalidDate && projection.onOrAfterDueDate && (
            <p className="mt-2 text-xs text-[var(--text-secondary)]">
              El adelanto cae en o después del próximo vencimiento: esa cuota no se modifica y el
              saldo reducido impacta las cuotas siguientes.
            </p>
          )}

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
            Se imputa 100% a capital. La comisión se estima según contrato.{" "}
            {strategy === "reduce_term"
              ? "Se mantiene la cuota y se acorta el plazo; la última cuota se ajusta si hace falta."
              : "Se mantiene el plazo y baja la cuota."}{" "}
            Si el saldo llega a 0, se cancelan las cuotas restantes.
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
                : strategy === "reduce_term"
                  ? "Reducir plazo"
                  : "Mantenés el plazo"}
            </span>
            <span className="rounded-full bg-[var(--color-success)]/10 px-2 py-0.5 text-xs font-semibold text-[var(--color-success-text)]">
              {canceled
                ? "Crédito cancelado"
                : strategy === "reduce_term"
                  ? projection.termReduction > 0
                    ? `${projection.termReduction} cuotas menos`
                    : "Última cuota ajustada"
                  : lowersNextCoupon
                    ? "Cuota más baja"
                    : "Siguientes más bajas"}
            </span>
            <span className="rounded-full bg-[var(--color-base-alt)] px-2 py-0.5 text-xs font-semibold text-[var(--text-secondary)]">
              {canceled ? "0 cuotas" : `${projection.newRemainingInstallments} cuotas`}
            </span>
          </div>

          <div className="mt-4 flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                Próxima cuota
              </p>
              <p className="mt-1 text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                {formatLoanAmount(loan, projection.currentAmount)}
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                {isUvaLoan && uvaValue
                  ? `${formatMoneyArs(projection.currentAmount * uvaValue)} estimado`
                  : "Cuota fija"}
              </p>
            </div>
            <span aria-hidden="true" className="text-[var(--text-tertiary)]">
              →
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                Próxima cuota nueva
              </p>
              <p className="mt-1 text-sm font-bold text-[var(--color-success-text)] tabular-nums">
                {formatLoanAmount(loan, newPayment)}
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                {isUvaLoan && uvaValue
                  ? `${formatMoneyArs(newPayment * uvaValue)} estimado`
                  : strategy === "reduce_term"
                    ? projection.termReduction > 0
                      ? `Fin ${formatDateShort(projection.newEndDate)}`
                      : "Cuota mantenida"
                    : "Misma fecha de fin"}
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-2">
            <div className="flex items-center gap-2">
              <span className="w-12 text-xs text-[var(--text-tertiary)]">Actual</span>
              <progress
                className="loan-progress flex-1"
                value={Math.max(projection.currentAmount, 0.01)}
                max={Math.max(projection.currentAmount, 0.01)}
                aria-label="Próxima cuota"
              />
              <span className="w-24 text-right text-xs text-[var(--text-secondary)] tabular-nums">
                {formatLoanAmount(loan, projection.currentAmount)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-12 text-xs text-[var(--text-tertiary)]">Nueva</span>
              <progress
                className="loan-progress flex-1"
                value={Math.max(newPayment, 0.01)}
                max={Math.max(projection.currentAmount, 0.01)}
                aria-label="Próxima cuota nueva"
              />
              <span className="w-24 text-right text-xs text-[var(--text-secondary)] tabular-nums">
                {formatLoanAmount(loan, newPayment)}
              </span>
            </div>
          </div>

          <dl
            aria-label="Detalle de la próxima cuota"
            className="mt-4 grid grid-cols-2 gap-2 text-xs"
          >
            <CouponMetric
              label="Interés actual"
              value={formatLoanAmount(loan, projection.currentInterest)}
              detail={
                isUvaLoan && uvaValue
                  ? formatMoneyArs(projection.currentInterest * uvaValue)
                  : undefined
              }
            />
            <CouponMetric
              label="Interés nuevo"
              value={formatLoanAmount(loan, projection.newInterest)}
              detail={
                isUvaLoan && uvaValue
                  ? formatMoneyArs(projection.newInterest * uvaValue)
                  : undefined
              }
            />
            <CouponMetric
              label="Capital actual"
              value={formatLoanAmount(loan, projection.currentCapital)}
            />
            <CouponMetric
              label="Capital nuevo"
              value={formatLoanAmount(loan, projection.newCapital)}
            />
          </dl>

          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            <MiniStat
              label="Plazo"
              value={canceled ? "0 cuotas" : `${projection.newRemainingInstallments} cuotas`}
              detail={
                canceled
                  ? "crédito cancelado"
                  : strategy === "reduce_term"
                    ? projection.termReduction > 0
                      ? `-${projection.termReduction} cuotas · ${formatDateShort(
                          projection.newEndDate,
                        )}`
                      : `fin ${formatDateShort(projection.newEndDate)}`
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
              date: prepaymentDate,
              strategy,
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
          <strong className="text-[var(--text-primary)]">
            {strategy === "reduce_term" ? "Reducir plazo:" : "Reducir cuota:"}
          </strong>{" "}
          {strategy === "reduce_term"
            ? "mantenés la cuota y el crédito termina antes. Si el adelanto elimina cuotas enteras, se quitan del cronograma y la última se ajusta."
            : "mantenés el plazo y baja la cuota."}{" "}
          {isUvaLoan ? "En UVA, el cálculo se hace en UVAs. " : ""}
          Cuando el saldo llega a 0, se cancelan las cuotas restantes.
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

function CouponMetric({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="rounded-lg bg-[var(--color-base-alt)] px-2.5 py-2">
      <dt className="text-xs text-[var(--text-tertiary)]">{label}</dt>
      <dd className="mt-0.5 text-xs font-bold text-[var(--text-primary)] tabular-nums">{value}</dd>
      {detail && <dd className="text-xs text-[var(--text-secondary)]">{detail}</dd>}
    </div>
  );
}
