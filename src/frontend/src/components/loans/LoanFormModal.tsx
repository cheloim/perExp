import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { LoanCreate, LoanType, LoanUnit } from "../../types/loans";
import { useFocusTrap } from "../../hooks/useFocusTrap";
import { CurrencyInput } from "../ui/CurrencyInput";
import Field from "../ui/Field";
import SymbolicIcon from "../SymbolicIcon";
import EntityCombobox from "./EntityCombobox";
import RadioCardGroup, { type RadioCardOption } from "./RadioCardGroup";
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

const FOCUS_RING =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary-strong)]";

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
 * New-loan modal.
 *
 * It uses its own portal instead of the shared Dialog because this form is
 * wider than the Dialog size scale and the approved mockup fixes the backdrop
 * at 42% black with a 2px backdrop blur. Focus, Escape, backdrop click, focus
 * trap and inert background follow the same contract as Dialog.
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
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const entityRef = useRef<HTMLInputElement | null>(null);
  const titleId = "new-loan-title";
  const descriptionId = "new-loan-description";

  // Registered before the focus trap on purpose: effect cleanups run in the
  // same order they were registered, so `inert` is removed before the trap
  // tries to restore focus to the trigger.
  useEffect(() => {
    if (!isOpen) return;
    const dialog = dialogRef.current;
    if (!dialog) return;

    const siblings = Array.from(document.body.children).filter(
      (child): child is HTMLElement =>
        child instanceof HTMLElement && child !== dialog && !child.contains(dialog),
    );
    const wasInert = siblings.map((child) => child.hasAttribute("inert"));
    for (const sibling of siblings) sibling.setAttribute("inert", "");

    return () => {
      siblings.forEach((sibling, index) => {
        if (!wasInert[index]) sibling.removeAttribute("inert");
      });
    };
  }, [isOpen]);

  const trapRef = useFocusTrap(isOpen, onClose);

  const setDialogRef = (node: HTMLDivElement | null) => {
    dialogRef.current = node;
    trapRef.current = node;
  };

  useEffect(() => {
    if (!isOpen) return;
    // The dialog mounts in a portal; focusing after mount lands on the first
    // meaningful field instead of the close button.
    const timer = window.setTimeout(() => entityRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setValues(INITIAL);
      setSubmitted(false);
      setValidationErrors({});
    }
  }, [isOpen]);

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setValues((current) => ({ ...current, [key]: value }));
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
      if (values.currentBalance == null || values.currentBalance <= 0)
        errors.currentBalance = "Ingresá el saldo de capital actual.";
      if (remaining <= 0) errors.remaining = "Ingresá las cuotas restantes.";
      if (!values.nextDueDate) errors.nextDueDate = "Ingresá el próximo vencimiento.";
    } else {
      if (values.principal == null || values.principal <= 0)
        errors.principal = "Ingresá el monto original.";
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

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex animate-modal-backdrop items-center justify-center bg-[rgba(0,0,0,0.42)] p-3 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        ref={setDialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        className="relative flex max-h-[92vh] w-full max-w-5xl animate-modal-content flex-col overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--color-surface)] shadow-xl focus:outline-none"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--border-color)] px-5 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg font-semibold text-[var(--text-primary)]">
              Nuevo crédito
            </h2>
            <p id={descriptionId} className="mt-1 text-xs text-[var(--text-secondary)]">
              Cargá las condiciones. Si ya pagaste cuotas, el formulario se adapta para calcular
              sólo las cuotas futuras.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-lg text-[var(--text-tertiary)] hover:bg-[var(--color-base-alt)] hover:text-[var(--text-primary)] ${FOCUS_RING}`}
          >
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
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
                        onChange={(unit) => set("unit", unit)}
                        columns={2}
                      />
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
                        label="Saldo de capital actual"
                        error={fieldError("currentBalance")}
                        required
                      >
                        <CurrencyInput
                          value={values.currentBalance}
                          onChange={(value) => set("currentBalance", value)}
                        />
                      </Field>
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
                      <Field label="Próximo vencimiento" error={fieldError("nextDueDate")} required>
                        <input
                          type="date"
                          value={values.nextDueDate}
                          onChange={(event) => set("nextDueDate", event.target.value)}
                          className="input"
                        />
                      </Field>
                      <Field label="Valor de cuota anterior" help="Opcional, sólo para referencia.">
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
                        label="Monto original"
                        error={fieldError("principal")}
                        help={`En ${unitSuffix}.`}
                        required
                      >
                        <CurrencyInput
                          value={values.principal}
                          onChange={(value) => set("principal", value)}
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
                        required
                        className="sm:col-span-2"
                      >
                        <input
                          type="date"
                          value={values.firstDueDate}
                          onChange={(event) => set("firstDueDate", event.target.value)}
                          className="input"
                        />
                      </Field>
                    </div>
                  )}

                  <div className="mt-4 rounded-lg bg-[var(--color-base-alt)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                    {started
                      ? "Crédito en curso: calculamos sólo las cuotas futuras desde el saldo actual. Las pasadas no se recalculan."
                      : "Crédito nuevo: calculamos el cronograma desde el monto original."}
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
                className="h-fit rounded-xl border border-[var(--border-color)] bg-[var(--color-base-alt)] p-4"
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
                  Sistema francés. Las cuotas pasadas no se recalculan; si cargás el saldo actual,
                  el cronograma futuro se calcula desde ahí.
                </p>
              </aside>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[var(--border-color)] px-5 py-3">
            <p className="text-xs text-[var(--text-tertiary)]">
              Las cuotas pasadas no se recalculan.
            </p>
            {error && (
              <p
                role="alert"
                className="order-first w-full text-sm text-[var(--color-danger-text)]"
              >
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
                disabled={isSaving}
                aria-busy={isSaving || undefined}
                className="gnome-btn-primary-strong text-sm disabled:opacity-50"
              >
                {isSaving ? "Creando…" : "Crear crédito"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body,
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
