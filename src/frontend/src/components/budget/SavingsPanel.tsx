import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  createSavingsAssignment,
  deleteSavingsAssignment,
  updateSavingsAssignment,
} from "../../api/client";
import type {
  BudgetOverviewResponse,
  BudgetSavingsAssignment,
  BudgetSavingsLabel,
} from "../../types";
import { formatDateDMY, formatMoney } from "../../utils/format";
import { formatMonth } from "../../utils/period";
import { showToast } from "../../utils/toast";
import { useFocusTrap } from "../../hooks/useFocusTrap";
import SymbolicIcon from "../SymbolicIcon";
import Dialog from "../ui/Dialog";
import DateInput from "../ui/DateInput";
import Field from "../ui/Field";
import { CurrencyInput } from "../ui/CurrencyInput";
import { Select } from "../ui/Select";
import { ConfirmDialog } from "../ConfirmDialog";
import {
  budgetApiErrorMessage,
  formatPercentage,
  invalidateBudgetQueries,
  savingsPercentage,
  todayIso,
} from "./utils";

function labelText(label: BudgetSavingsLabel): string {
  if (label === "ahorro") return "Ahorro";
  if (label === "inversion") return "Inversión";
  return "Sin etiqueta";
}

function AssignmentDialog({
  assignment,
  currency,
  cutoffMonth,
  onClose,
}: {
  assignment?: BudgetSavingsAssignment | null;
  currency: string;
  cutoffMonth: string | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [date, setDate] = useState(assignment?.date ?? todayIso());
  const [amount, setAmount] = useState<number | null>(assignment?.amount ?? null);
  const [label, setLabel] = useState<string>(assignment?.label ?? "");
  const [note, setNote] = useState(assignment?.note ?? "");
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      const normalizedLabel: BudgetSavingsLabel =
        label === "ahorro" || label === "inversion" ? label : null;
      const payload = {
        date,
        amount: amount as number,
        label: normalizedLabel,
        note: note.trim(),
      };
      if (assignment) return updateSavingsAssignment(assignment.id, payload);
      return createSavingsAssignment(payload);
    },
    onSuccess: () => {
      invalidateBudgetQueries(queryClient);
      showToast(assignment ? "Asignación actualizada" : "Ahorro registrado", "success");
      onClose();
    },
  });

  const submit = async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError("Ingresá una fecha válida.");
      return;
    }
    if (cutoffMonth && date < `${cutoffMonth}-01`) {
      setError(`La fecha debe ser desde el inicio del plan (${formatMonth(cutoffMonth)}).`);
      return;
    }
    if (amount === null || amount <= 0) {
      setError("Ingresá un monto mayor a cero.");
      return;
    }
    setError(null);
    try {
      await mutation.mutateAsync();
    } catch (err) {
      setError(budgetApiErrorMessage(err, "No se pudo guardar la asignación."));
    }
  };

  return (
    <Dialog
      isOpen
      onClose={onClose}
      title={assignment ? "Editar asignación" : "Registrar ahorro o inversión"}
      description={`Monto en ${currency} · Etiqueta opcional para separar Ahorro de Inversión.`}
      size="md"
      closeLabel="Cerrar diálogo de asignación"
      footer={
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={mutation.isPending}
            className="gnome-btn-secondary text-sm disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={mutation.isPending}
            className="gnome-btn-primary text-sm disabled:opacity-50"
          >
            {mutation.isPending ? "Guardando…" : "Guardar"}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Fecha" id="savings-assignment-date" required>
            <DateInput id="savings-assignment-date" value={date} onChange={setDate} />
          </Field>
          <Field label="Monto" id="savings-assignment-amount" required>
            <CurrencyInput
              id="savings-assignment-amount"
              value={amount}
              onChange={(value) => setAmount(value)}
              placeholder="0,00"
            />
          </Field>
        </div>
        <Field label="Etiqueta" id="savings-assignment-label">
          <Select
            id="savings-assignment-label"
            value={label}
            onChange={setLabel}
            options={[
              { value: "", label: "Sin etiqueta" },
              { value: "ahorro", label: "Ahorro" },
              { value: "inversion", label: "Inversión" },
            ]}
          />
        </Field>
        <Field label="Nota" id="savings-assignment-note">
          <textarea
            id="savings-assignment-note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={2}
            placeholder="Ej: Fondo de emergencia"
            className="input w-full"
          />
        </Field>
        {error && (
          <p role="alert" className="text-xs text-[var(--color-danger-text)]">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}

export default function SavingsPanel({
  overview,
  onClose,
}: {
  overview: BudgetOverviewResponse;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const trapRef = useFocusTrap(true, onClose);
  const { savings } = overview;
  const currency = overview.currency;
  const cutoffMonth = savings.cutoff_month ?? overview.cutoff_month;
  const monthLabel = formatMonth(overview.month);
  const pct = savingsPercentage(overview);
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<BudgetSavingsAssignment | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BudgetSavingsAssignment | null>(null);

  const deleteMutation = useMutation({
    mutationFn: (id: number) => deleteSavingsAssignment(id),
    onSuccess: () => {
      invalidateBudgetQueries(queryClient);
      showToast("Asignación eliminada", "success");
    },
  });

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteMutation.mutateAsync(deleteTarget.id);
    } catch (err) {
      showToast(budgetApiErrorMessage(err, "No se pudo eliminar la asignación."), "error");
    } finally {
      setDeleteTarget(null);
    }
  };

  const savingsStatus = (() => {
    if (savings.target <= 0) return "Sin meta";
    if (savings.met) return savings.assigned > savings.target ? "Meta superada" : "Meta lograda";
    return "En curso";
  })();

  const progressWidth = Math.min(pct, 100);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30" aria-hidden="true" onClick={onClose} />
      <div
        ref={trapRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="savings-panel-title"
        className="relative flex w-full max-w-md flex-col overflow-y-auto border-l border-[var(--border-color)] bg-[var(--color-surface)] shadow-xl animate-slide-in"
      >
        <div className="sticky top-0 z-10 border-b border-[var(--border-color)] bg-[var(--color-surface)] px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="savings-panel-title" className="text-base font-semibold text-primary">
                Ahorro · 20%
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {monthLabel} · Meta {formatMoney(savings.target, currency)}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar detalle del 20%"
              className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-[var(--text-tertiary)] transition-colors hover:bg-[var(--color-base-alt)]"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        <div className="space-y-6 px-5 py-4">
          <section aria-label="Resumen del 20%">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-[var(--border-color)] p-3">
                <p className="text-xs text-[var(--text-tertiary)]">Meta</p>
                <p className="mt-1 text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                  {formatMoney(savings.target, currency)}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-color)] p-3">
                <p className="text-xs text-[var(--text-tertiary)]">Asignado</p>
                <p className="mt-1 text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                  {formatMoney(savings.assigned, currency)}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-color)] p-3">
                <p className="text-xs text-[var(--text-tertiary)]">
                  {savings.remaining >= 0 ? "Restante" : "Superaste la meta por"}
                </p>
                <p
                  className={`mt-1 text-sm font-semibold tabular-nums ${
                    savings.remaining >= 0
                      ? "text-[var(--text-primary)]"
                      : "text-[var(--color-success-text)]"
                  }`}
                >
                  {formatMoney(Math.abs(savings.remaining), currency)}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-color)] p-3">
                <p className="text-xs text-[var(--text-tertiary)]">Acumulado hasta {monthLabel}</p>
                <p className="mt-1 text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                  {formatMoney(savings.accumulated, currency)}
                </p>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between gap-2 text-xs">
              <span className="text-[var(--text-secondary)]">
                {formatPercentage(pct)} de la meta · {savingsStatus}
              </span>
              {cutoffMonth && (
                <span className="text-[var(--text-tertiary)]">
                  desde {formatMonth(cutoffMonth)}
                </span>
              )}
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--color-base-alt)]">
              <div
                className="h-full rounded-full bg-[var(--color-success)]"
                style={{ width: `${progressWidth}%` }}
              />
            </div>
          </section>

          <section aria-label="Desglose del 20%" className="space-y-3">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Desglose</h3>
            <div className="rounded-lg border border-[var(--border-color)] p-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-medium text-[var(--text-primary)]">Ahorro/Inversión</h4>
                <span className="text-xs text-[var(--text-tertiary)]">Manual</span>
              </div>
              <div className="mt-2 flex justify-between text-xs text-[var(--text-secondary)]">
                <span>Asignado del mes</span>
                <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                  {formatMoney(savings.ahorro_inversion.assigned, currency)}
                </span>
              </div>
              <div className="mt-1 flex justify-between text-xs text-[var(--text-secondary)]">
                <span>Acumulado</span>
                <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                  {formatMoney(savings.ahorro_inversion.accumulated, currency)}
                </span>
              </div>
            </div>
            <div className="rounded-lg border border-[var(--border-color)] p-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-medium text-[var(--text-primary)]">Adelantos</h4>
                <Link
                  to="/loans"
                  className="text-xs font-medium text-[var(--color-primary-strong)] hover:underline"
                >
                  Ir a Créditos
                </Link>
              </div>
              <p className="mt-0.5 text-xs text-[var(--text-tertiary)]">
                Automático desde Créditos
              </p>
              <div className="mt-2 flex justify-between text-xs text-[var(--text-secondary)]">
                <span>Asignado del mes</span>
                <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                  {formatMoney(savings.adelantos.assigned, currency)}
                </span>
              </div>
              <div className="mt-1 flex justify-between text-xs text-[var(--text-secondary)]">
                <span>Acumulado</span>
                <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                  {formatMoney(savings.adelantos.accumulated, currency)}
                </span>
              </div>
            </div>
          </section>

          <section aria-label="Asignaciones manuales" className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Asignaciones manuales
              </h3>
              {overview.has_plan && (
                <button
                  type="button"
                  onClick={() => setShowCreate(true)}
                  className="gnome-btn-primary min-h-9 px-3 text-xs"
                >
                  Registrar
                </button>
              )}
            </div>
            {!overview.has_plan ? (
              <p className="rounded-lg border border-dashed border-[var(--border-color)] px-3 py-3 text-xs text-[var(--text-tertiary)]">
                Primero armá el plan del mes para poder registrar ahorro o inversión.
              </p>
            ) : savings.manual_assignments.length === 0 ? (
              <p className="rounded-lg border border-dashed border-[var(--border-color)] px-3 py-3 text-xs text-[var(--text-tertiary)]">
                Todavía no registraste ahorro o inversión este mes.
              </p>
            ) : (
              <div className="overflow-hidden rounded-lg border border-[var(--border-color)]">
                {savings.manual_assignments.map((assignment) => (
                  <div
                    key={assignment.id}
                    className="flex items-start justify-between gap-3 border-b border-[var(--border-color)] px-3 py-2.5 last:border-b-0"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        {formatMoney(assignment.amount, assignment.currency ?? currency)}
                        <span className="ml-2 rounded-full bg-[var(--color-base-alt)] px-2 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
                          {labelText(assignment.label)}
                        </span>
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--text-tertiary)]">
                        {formatDateDMY(assignment.date, assignment.date)}
                        {assignment.note ? ` · ${assignment.note}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setEditing(assignment)}
                        aria-label={`Editar asignación del ${assignment.date}`}
                        title="Editar asignación"
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-tertiary)] transition-colors hover:bg-[var(--color-base-alt)] hover:text-[var(--color-primary-strong)]"
                      >
                        <SymbolicIcon name="pencil" size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(assignment)}
                        aria-label={`Eliminar asignación del ${assignment.date}`}
                        title="Eliminar asignación"
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-tertiary)] transition-colors hover:bg-[var(--color-danger)]/10 hover:text-[var(--color-danger-text)]"
                      >
                        <SymbolicIcon name="trash" size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section aria-label="Adelantos del mes" className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Adelantos del mes
              </h3>
              <Link
                to="/loans"
                className="text-xs font-medium text-[var(--color-primary-strong)] hover:underline"
              >
                Ver en Créditos
              </Link>
            </div>
            <p className="text-xs text-[var(--text-tertiary)]">
              Se calculan automáticamente desde los adelantos de capital de Créditos (solo lectura).
            </p>
            {savings.prepayments.length === 0 ? (
              <p className="rounded-lg border border-dashed border-[var(--border-color)] px-3 py-3 text-xs text-[var(--text-tertiary)]">
                No hay adelantos registrados este mes.
              </p>
            ) : (
              <div className="overflow-hidden rounded-lg border border-[var(--border-color)]">
                {savings.prepayments.map((prepayment) => (
                  <div
                    key={prepayment.id}
                    className="flex items-center justify-between gap-3 border-b border-[var(--border-color)] px-3 py-2.5 last:border-b-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm text-[var(--text-primary)]">
                        {prepayment.loan_label}
                      </p>
                      <p className="text-xs text-[var(--text-tertiary)]">
                        {formatDateDMY(prepayment.date, prepayment.date)}
                      </p>
                    </div>
                    <p className="whitespace-nowrap text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                      {formatMoney(prepayment.amount, currency)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {showCreate && (
        <AssignmentDialog
          currency={currency}
          cutoffMonth={cutoffMonth}
          onClose={() => setShowCreate(false)}
        />
      )}
      {editing && (
        <AssignmentDialog
          assignment={editing}
          currency={currency}
          cutoffMonth={cutoffMonth}
          onClose={() => setEditing(null)}
        />
      )}
      <ConfirmDialog
        isOpen={deleteTarget !== null}
        title="Eliminar asignación"
        message="Se eliminará esta asignación manual del 20%. Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
        pending={deleteMutation.isPending}
      />
    </div>
  );
}
