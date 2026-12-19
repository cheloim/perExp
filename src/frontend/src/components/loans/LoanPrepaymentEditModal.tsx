import { useEffect, useState } from "react";
import type { Loan, LoanPrepayment, LoanPrepaymentUpdate, LoanUnit } from "../../types/loans";
import DateInput from "../ui/DateInput";
import Dialog from "../ui/Dialog";
import Field from "../ui/Field";
import { formatLoanAmount, formatMoneyArs, localTodayISO } from "./loanMath";

interface LoanPrepaymentEditModalProps {
  isOpen: boolean;
  onClose: () => void;
  loan: Loan;
  prepayment: LoanPrepayment | null;
  onSubmit: (data: LoanPrepaymentUpdate) => Promise<unknown>;
  isPending: boolean;
  error?: string | null;
}

const FOCUS_RING =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary-strong)]";

/** Edit an existing capital advance; the backend replays later history. */
export default function LoanPrepaymentEditModal({
  isOpen,
  onClose,
  loan,
  prepayment,
  onSubmit,
  isPending,
  error = null,
}: LoanPrepaymentEditModalProps) {
  const isUvaLoan = loan.unit === "UVA";
  const [unit, setUnit] = useState<LoanUnit>(isUvaLoan ? "UVA" : "ARS");
  const [amount, setAmount] = useState(0);
  const [date, setDate] = useState(localTodayISO());
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!isOpen || !prepayment) return;
    setUnit(loan.unit);
    setAmount(prepayment.amount);
    setDate(prepayment.date);
    setNotes(prepayment.notes ?? "");
  }, [isOpen, prepayment, loan.unit]);

  const uvaValue = prepayment?.impact?.uva_value ?? loan.uva_value;
  const amountInLoanUnit = isUvaLoan
    ? unit === "UVA"
      ? amount
      : amount / (uvaValue ?? 1)
    : amount;
  const canChangeUnit = isUvaLoan && Boolean(uvaValue);

  const changeUnit = (next: LoanUnit) => {
    if (next === unit || !canChangeUnit) return;
    if (next === "UVA") setAmount(Math.max(0, Number((amount / (uvaValue ?? 1)).toFixed(2))));
    else setAmount(Math.max(0, Math.round(amount * (uvaValue ?? 1) * 100) / 100));
    setUnit(next);
  };

  const close = () => {
    if (!isPending) onClose();
  };

  const valid = amount > 0 && Boolean(date);

  return (
    <Dialog
      isOpen={isOpen}
      onClose={close}
      title="Editar adelanto de capital"
      description="Se recalcula el saldo y el cronograma; los pagos y adelantos posteriores se vuelven a aplicar."
      size="md"
      closeLabel="Cerrar edición de adelanto"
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
              void onSubmit({
                amount,
                unit,
                date,
                notes,
              })
                .then(onClose)
                .catch(() => {
                  /* The parent renders the request error. */
                });
            }}
            disabled={!valid || isPending}
            className={`gnome-btn-primary-strong text-sm disabled:opacity-50 ${FOCUS_RING}`}
          >
            {isPending ? "Guardando…" : "Guardar cambios"}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {error && (
          <p
            role="alert"
            className="rounded-lg border border-[var(--color-danger)]/30 bg-[var(--color-danger)]/10 px-3 py-2 text-xs text-[var(--color-danger-text)]"
          >
            {error}
          </p>
        )}
        <div>
          <div className="mb-1 flex items-center justify-between gap-3">
            <label
              htmlFor="loan-prepayment-edit-amount"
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
                {(["ARS", "UVA"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={unit === option}
                    disabled={option === "UVA" && !canChangeUnit}
                    onClick={() => changeUnit(option)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS_RING} ${
                      unit === option
                        ? "bg-[var(--color-surface)] text-[var(--text-primary)] shadow-sm"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    {option}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <input
              id="loan-prepayment-edit-amount"
              type="number"
              min={0}
              step={isUvaLoan && unit === "UVA" ? 1 : 10_000}
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(Math.max(0, Number(event.target.value) || 0))}
              aria-describedby="loan-prepayment-edit-conversion"
              className="input text-right tabular-nums"
            />
            <span className="text-xs font-semibold text-[var(--text-secondary)]">{unit}</span>
          </div>
          <p
            id="loan-prepayment-edit-conversion"
            className="mt-1 text-xs text-[var(--text-secondary)]"
          >
            {isUvaLoan && uvaValue
              ? `Equivale a ${formatLoanAmount(loan, amountInLoanUnit)} · ${formatMoneyArs(
                  amountInLoanUnit * uvaValue,
                )}`
              : `Equivale a ${formatMoneyArs(amountInLoanUnit)}`}
          </p>
        </div>
        <div className="max-w-xs">
          <Field label="Fecha del adelanto" help="Formato dd/mm/yyyy." required>
            <DateInput value={date} onChange={setDate} />
          </Field>
        </div>
        <Field label="Notas (opcional)" id="loan-prepayment-edit-notes">
          <textarea
            id="loan-prepayment-edit-notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            rows={3}
            className="input w-full"
            placeholder="Ej: adelanto por bonus"
          />
        </Field>
      </div>
    </Dialog>
  );
}
