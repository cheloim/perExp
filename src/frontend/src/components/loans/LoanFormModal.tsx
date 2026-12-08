import { useEffect, useRef, useState } from "react";
import type { LoanCreate, LoanType, LoanUnit } from "../../types/loans";
import { CurrencyInput, formatCurrencyAR } from "../ui/CurrencyInput";
import DateInput from "../ui/DateInput";
import Dialog from "../ui/Dialog";
import Field from "../ui/Field";
import RadioCardGroup, { type RadioCardOption } from "../ui/RadioCardGroup";
import SymbolicIcon from "../SymbolicIcon";
import EntityCombobox from "./EntityCombobox";
import { expectedTea, formatPercent } from "./loanMath";

interface LoanFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: LoanCreate) => Promise<unknown>;
  isSaving?: boolean;
  error?: string | null;
}

interface FormValues {
  type: LoanType;
  entity: string;
  unit: LoanUnit;
  paidInstallments: string;
  principal: number | null;
  termTotal: string;
  firstDueDate: string;
  currentBalance: number | null;
  remainingInstallments: string;
  nextDueDate: string;
  previousPayment: number | null;
  tna: string;
  tea: string;
  notes: string;
}

const INITIAL: FormValues = {
  type: "hipotecario",
  entity: "",
  unit: "ARS",
  paidInstallments: "0",
  principal: null,
  termTotal: "",
  firstDueDate: "",
  currentBalance: null,
  remainingInstallments: "",
  nextDueDate: "",
  previousPayment: null,
  tna: "",
  tea: "",
  notes: "",
};

const TYPE_OPTIONS: RadioCardOption<LoanType>[] = [
  {
    value: "hipotecario",
    label: "Hipotecario",
    description: "Vivienda · UVA o pesos",
    icon: <SymbolicIcon name="bank" size={16} />,
  },
  {
    value: "prendario",
    label: "Prendario",
    description: "Bien en garantía",
    icon: <SymbolicIcon name="car" size={16} />,
  },
  {
    value: "personal",
    label: "Personal",
    description: "Sin garantía",
    icon: <SymbolicIcon name="wallet" size={16} />,
  },
];

const UNIT_OPTIONS: RadioCardOption<LoanUnit>[] = [
  {
    value: "ARS",
    label: "ARS",
    description: "Pesos, tasa fija",
    icon: <SymbolicIcon name="cash" size={16} />,
  },
  {
    value: "UVA",
    label: "UVA",
    description: "Capital indexado por CER",
    icon: <SymbolicIcon name="chart-bar" size={16} />,
  },
];

function toNumber(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

function toCount(value: string): number {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/**
 * New-loan modal, built on the shared wide Dialog.
 *
 * The Dialog owns the backdrop, focus trap, Escape handling and focus
 * restoration; this component keeps the form sections and the summary rail.
 */
export default function LoanFormModal({
  isOpen,
  onClose,
  onSubmit,
  isSaving = false,
  error = null,
}: LoanFormModalProps) {
  const [values, setValues] = useState<FormValues>(INITIAL);
  const [submitted, setSubmitted] = useState(false);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const [unitNotice, setUnitNotice] = useState(false);
  const entityRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setValues(INITIAL);
      setSubmitted(false);
      setValidationErrors({});
      setUnitNotice(false);
    }
  }, [isOpen]);

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setValues((current) => ({ ...current, [key]: value }));
  };

  const changeUnit = (unit: LoanUnit) => {
    if (unit === values.unit) return;
    setValues((current) => ({
      ...current,
      unit,
      principal: null,
      currentBalance: null,
      previousPayment: null,
    }));
    setSubmitted(false);
    setValidationErrors({});
    setUnitNotice(true);
  };

  const paid = toCount(values.paidInstallments);
  const started = paid > 0;
  const remaining = started ? toCount(values.remainingInstallments) : 0;
  const totalTerm = started ? paid + remaining : toCount(values.termTotal);
  const tna = toNumber(values.tna);
  const tea = toNumber(values.tea);
  const threshold = totalTerm > 0 ? Math.ceil(totalTerm * 0.25) : 0;

  const validate = (): Record<string, string> => {
    const errors: Record<string, string> = {};
    if (!values.entity.trim()) errors.entity = "Ingresá la entidad.";
    if (tna == null || tna <= 0) errors.tna = "La TNA es obligatoria y debe ser mayor a 0.";
    if (tea == null || tea <= 0) errors.tea = "La TEA es obligatoria y debe ser mayor a 0.";
    if (tna != null && tna > 0 && tea != null && tea > 0) {
      const expected = expectedTea(tna);
      if (Math.abs(expected - tea) > 0.05) {
        errors.tea = `La TEA no coincide con la TNA (esperada ${expected.toFixed(2)}%).`;
      }
    }

    if (started) {
      if (values.principal != null && values.principal <= 0)
        errors.principal = "La deuda original debe ser mayor a 0.";
      if (values.currentBalance == null || values.currentBalance <= 0)
        errors.currentBalance = "Ingresá el saldo actual.";
      if (remaining <= 0) errors.remaining = "Ingresá las cuotas restantes.";
      if (!values.nextDueDate) errors.nextDueDate = "Ingresá el próximo vencimiento.";
    } else {
      if (values.principal == null || values.principal <= 0)
        errors.principal = "Ingresá la deuda original.";
      if (toCount(values.termTotal) <= 0) errors.termTotal = "Ingresá el plazo en meses.";
      if (!values.firstDueDate) errors.firstDueDate = "Ingresá el primer vencimiento.";
    }
    return errors;
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    const errors = validate();
    setValidationErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const payload: LoanCreate = {
      type: values.type,
      entity: values.entity.trim(),
      unit: values.unit,
      paid_installments: paid,
      tna: tna as number,
      tea: tea as number,
      notes: values.notes.trim(),
      ...(started
        ? {
            ...(values.principal != null ? { principal: values.principal } : {}),
            current_balance: values.currentBalance as number,
            remaining_installments: remaining,
            next_due_date: values.nextDueDate,
          }
        : {
            principal: values.principal as number,
            term_total: toCount(values.termTotal),
            first_due_date: values.firstDueDate,
          }),
    };
    void onSubmit(payload).catch(() => {
      /* The page owns the request error and renders it above the footer. */
    });
  };

  if (!isOpen) return null;

  const fieldError = (key: string) => (submitted ? validationErrors[key] : undefined);
  const unitSuffix = values.unit === "UVA" ? "UVA" : "ARS";
  const originalLabel = `Deuda original (${unitSuffix})`;
  const balanceLabel = `Saldo actual (${unitSuffix})`;
  const previousPaymentLabel = `Cuota anterior (${unitSuffix})`;
  const formatAmount = (value: number | null) =>
    value == null ? "—" : `${formatCurrencyAR(value)} ${unitSuffix}`;
  const newLoanBalance = values.principal == null ? "—" : formatCurrencyAR(values.principal);
  const balanceExceedsPrincipal =
    started &&
    values.principal != null &&
    values.currentBalance != null &&
    values.currentBalance > values.principal;

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title="Nuevo crédito"
      description="Cargá las condiciones. Si ya pagaste cuotas, el formulario se adapta para calcular sólo las cuotas futuras."
      size="2xl"
      initialFocusRef={entityRef}
      bodyClassName="p-5"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[var(--text-tertiary)]">
            Las cuotas pasadas no se recalculan.
          </p>
          {error && (
            <p role="alert" className="w-full text-sm text-[var(--color-danger-text)]">
              {error}
            </p>
          )}
          <div className="ml-auto flex gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="gnome-btn-secondary text-sm disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="loan-form"
              disabled={isSaving}
              aria-busy={isSaving || undefined}
              className="gnome-btn-primary-strong text-sm disabled:opacity-50"
            >
              {isSaving ? "Creando…" : "Crear crédito"}
            </button>
          </div>
        </div>
      }
    >
      <form id="loan-form" onSubmit={handleSubmit}>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
          <div className="space-y-6">
            <section aria-labelledby="loan-product-title">
              <SectionHeading id="loan-product-title" step={1} title="Producto" />
              <div className="space-y-4">
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                    Tipo de crédito
                  </p>
                  <RadioCardGroup
                    label="Tipo de crédito"
                    value={values.type}
                    options={TYPE_OPTIONS}
                    onChange={(type) => set("type", type)}
                  />
                </div>

                <div>
                  <label
                    htmlFor="loan-entity"
                    className="mb-1 block text-sm font-medium text-[var(--text-primary)]"
                  >
                    Entidad
                  </label>
                  <EntityCombobox
                    id="loan-entity"
                    value={values.entity}
                    onChange={(entity) => set("entity", entity)}
                    inputRef={entityRef}
                    invalid={Boolean(fieldError("entity"))}
                  />
                  {fieldError("entity") && (
                    <p role="alert" className="mt-1 text-xs text-[var(--color-danger-text)]">
                      {fieldError("entity")}
                    </p>
                  )}
                </div>

                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                    Moneda / indexación
                  </p>
                  <RadioCardGroup
                    label="Moneda o indexación"
                    value={values.unit}
                    options={UNIT_OPTIONS}
                    onChange={changeUnit}
                    columns={2}
                  />
                  {unitNotice && (
                    <p role="status" className="mt-2 text-xs text-[var(--color-warning-text)]">
                      Cambiaste la unidad. Limpiamos los importes para que no se mezclen ARS y UVA.
                    </p>
                  )}
                </div>
              </div>
            </section>

            <section aria-labelledby="loan-situation-title">
              <SectionHeading id="loan-situation-title" step={2} title="Situación" />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Cuotas ya pagas"
                  help={
                    started
                      ? "Como cargaste cuotas pagas, asumimos que el crédito ya comenzó."
                      : "Si cargás cuotas pagas, asumimos que el crédito ya comenzó."
                  }
                >
                  <input
                    type="number"
                    min={0}
                    step={1}
                    inputMode="numeric"
                    value={values.paidInstallments}
                    onChange={(event) => set("paidInstallments", event.target.value)}
                    className="input"
                  />
                </Field>
                <Field label="Plazo total" help="Se calcula con las cuotas pagas y restantes.">
                  <input
                    type="text"
                    readOnly
                    aria-readonly="true"
                    value={totalTerm > 0 ? `${totalTerm} cuotas` : "—"}
                    className="input text-[var(--text-secondary)]"
                  />
                </Field>
              </div>

              {started ? (
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <Field
                    label={originalLabel}
                    error={fieldError("principal")}
                    help={`Opcional. En ${unitSuffix}.`}
                  >
                    <CurrencyInput
                      value={values.principal}
                      onChange={(value) => set("principal", value)}
                    />
                  </Field>
                  <Field
                    label={balanceLabel}
                    error={fieldError("currentBalance")}
                    help={`En ${unitSuffix}.`}
                    required
                  >
                    <CurrencyInput
                      value={values.currentBalance}
                      onChange={(value) => set("currentBalance", value)}
                    />
                  </Field>
                  {balanceExceedsPrincipal && (
                    <p
                      role="status"
                      className="text-xs text-[var(--color-warning-text)] sm:col-span-2"
                    >
                      El saldo actual supera la deuda original. Revisá que ambos importes estén en
                      la misma unidad.
                    </p>
                  )}
                  <Field label="Cuotas restantes" error={fieldError("remaining")} required>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      inputMode="numeric"
                      value={values.remainingInstallments}
                      onChange={(event) => set("remainingInstallments", event.target.value)}
                      className="input"
                    />
                  </Field>
                  <Field
                    label="Próximo vencimiento"
                    error={fieldError("nextDueDate")}
                    help="Formato dd/mm/yyyy."
                    required
                  >
                    <DateInput
                      value={values.nextDueDate}
                      onChange={(value) => set("nextDueDate", value)}
                    />
                  </Field>
                  <Field
                    label={previousPaymentLabel}
                    help={`Opcional, sólo para referencia. En ${unitSuffix}.`}
                    className="sm:col-span-2"
                  >
                    <CurrencyInput
                      value={values.previousPayment}
                      onChange={(value) => set("previousPayment", value)}
                      placeholder="Opcional"
                    />
                  </Field>
                </div>
              ) : (
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <Field
                    label={originalLabel}
                    error={fieldError("principal")}
                    help={`En ${unitSuffix}.`}
                    required
                  >
                    <CurrencyInput
                      value={values.principal}
                      onChange={(value) => set("principal", value)}
                    />
                  </Field>
                  <Field label={balanceLabel} help="Igual a la deuda original en un crédito nuevo.">
                    <input
                      type="text"
                      readOnly
                      aria-readonly="true"
                      value={newLoanBalance}
                      className="input text-[var(--text-secondary)]"
                    />
                  </Field>
                  <Field label="Plazo (meses)" error={fieldError("termTotal")} required>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      inputMode="numeric"
                      value={values.termTotal}
                      onChange={(event) => set("termTotal", event.target.value)}
                      className="input"
                      placeholder="Ej. 240"
                    />
                  </Field>
                  <Field
                    label="Primer vencimiento"
                    error={fieldError("firstDueDate")}
                    help="Formato dd/mm/yyyy."
                    required
                    className="sm:col-span-2"
                  >
                    <DateInput
                      value={values.firstDueDate}
                      onChange={(value) => set("firstDueDate", value)}
                    />
                  </Field>
                </div>
              )}

              <div className="mt-4 rounded-lg bg-[var(--color-base-alt)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                <p>
                  {started
                    ? "Crédito en curso: calculamos sólo las cuotas futuras desde el saldo actual. Las pasadas no se recalculan."
                    : "Crédito nuevo: calculamos el cronograma desde la deuda original. El saldo actual es igual a la deuda original."}
                </p>
                <p className="mt-1 text-[var(--text-tertiary)]">
                  Los importes se ingresan en {unitSuffix}; en UVA no se convierten desde pesos.
                </p>
              </div>
            </section>

            <section aria-labelledby="loan-conditions-title">
              <SectionHeading id="loan-conditions-title" step={3} title="Condiciones" />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="TNA (%)" error={fieldError("tna")} required>
                  <input
                    type="number"
                    step="0.01"
                    inputMode="decimal"
                    value={values.tna}
                    onChange={(event) => set("tna", event.target.value)}
                    className="input"
                    placeholder="Ej. 7,50"
                  />
                </Field>
                <Field label="TEA (%)" error={fieldError("tea")} required>
                  <input
                    type="number"
                    step="0.01"
                    inputMode="decimal"
                    value={values.tea}
                    onChange={(event) => set("tea", event.target.value)}
                    className="input"
                    placeholder="Ej. 7,76"
                  />
                </Field>
                <Field
                  label="Notas"
                  help="Opcional. No se comparte con los bots."
                  className="sm:col-span-2"
                >
                  <textarea
                    value={values.notes}
                    onChange={(event) => set("notes", event.target.value)}
                    className="input"
                    rows={2}
                  />
                </Field>
              </div>
              <p className="mt-2 text-xs text-[var(--text-tertiary)]">
                Sistema francés. La TEA se valida contra la TNA y se puede corregir.
              </p>
            </section>
          </div>

          <aside
            aria-label="Resumen del crédito"
            className="sticky top-0 h-fit rounded-xl border border-[var(--border-color)] bg-[var(--color-base-alt)] p-4"
          >
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
              Resumen
            </h3>
            <dl className="mt-3 space-y-2.5">
              <SummaryLine
                label="Tipo"
                value={TYPE_OPTIONS.find((o) => o.value === values.type)?.label ?? "—"}
              />
              <SummaryLine label="Entidad" value={values.entity.trim() || "—"} />
              <SummaryLine label="Moneda" value={values.unit} />
              <SummaryLine label="Situación" value={started ? "En curso" : "Nuevo"} />
              <SummaryLine label="Deuda original" value={formatAmount(values.principal)} />
              <SummaryLine
                label="Saldo actual"
                value={formatAmount(started ? values.currentBalance : values.principal)}
              />
              <SummaryLine
                label="Plazo total"
                value={totalTerm > 0 ? `${totalTerm} cuotas` : "—"}
              />
              <SummaryLine
                label="25% del plazo"
                value={threshold > 0 ? `Cuota ${threshold}` : "—"}
              />
              <SummaryLine
                label="TNA / TEA"
                value={
                  tna != null || tea != null
                    ? `${tna != null ? formatPercent(tna) : "—"} / ${
                        tea != null ? formatPercent(tea) : "—"
                      }`
                    : "—"
                }
              />
            </dl>
            <p className="mt-4 text-xs text-[var(--text-tertiary)]">
              Sistema francés. Las cuotas pasadas no se recalculan; el cronograma futuro se calcula
              desde el saldo actual. En UVA, los importes se ingresan en UVAs y se valúan con la
              cotización BCRA.
            </p>
          </aside>
        </div>
      </form>
    </Dialog>
  );
}

function SectionHeading({ id, step, title }: { id: string; step: number; title: string }) {
  return (
    <div className="mb-3 flex items-center gap-2 border-b border-[var(--border-color)] pb-2">
      <h3
        id={id}
        className="text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)]"
      >
        {title}
      </h3>
      <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--color-base-alt)] px-1.5 text-xs font-semibold text-[var(--text-secondary)]">
        {step}
      </span>
    </div>
  );
}

function SummaryLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3 text-sm">
      <dt className="text-[var(--text-tertiary)]">{label}</dt>
      <dd className="max-w-[65%] break-words text-right font-semibold text-[var(--text-primary)]">
        {value}
      </dd>
    </div>
  );
}
