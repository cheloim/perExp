import SymbolicIcon from "../SymbolicIcon";
import type { IconName } from "../SymbolicIcon";

export interface BudgetStatusTone {
  label: string;
  icon: IconName;
  color: string;
  textColor: string;
}

/**
 * Budget health is never colour-only: every band carries a distinct label and
 * a distinct icon shape, so it survives monochrome and colour-blind rendering.
 */
export function budgetStatusForPct(pct: number): BudgetStatusTone {
  if (pct >= 100) {
    return {
      label: "Excedido",
      icon: "warning",
      color: "var(--color-danger)",
      textColor: "var(--color-danger-text)",
    };
  }
  if (pct >= 90) {
    return {
      label: "Alerta",
      icon: "bell",
      color: "var(--color-warning)",
      textColor: "var(--color-warning-text)",
    };
  }
  if (pct >= 80) {
    return {
      label: "Cuidado",
      icon: "eye",
      color: "var(--color-warning)",
      textColor: "var(--color-warning-text)",
    };
  }
  if (pct >= 60) {
    return {
      label: "Normal",
      icon: "chart-bar",
      color: "var(--color-warning)",
      textColor: "var(--color-warning-text)",
    };
  }
  return {
    label: "Bien",
    icon: "check",
    color: "var(--color-success)",
    textColor: "var(--color-success-text)",
  };
}

const BACKEND_STATUS: Record<string, { label: string; icon: IconName }> = {
  exceeded: { label: "Excedido", icon: "warning" },
  warning: { label: "Alerta", icon: "bell" },
  ok: { label: "Bien", icon: "check" },
  no_budget: { label: "Sin presupuesto", icon: "folder" },
};

export function budgetStatusFromBackend(status: string): { label: string; icon: IconName } {
  return BACKEND_STATUS[status] ?? BACKEND_STATUS.no_budget;
}

export function budgetStatusColorFromBackend(status: string): string {
  if (status === "exceeded") return "var(--color-danger-text)";
  if (status === "warning") return "var(--color-warning-text)";
  if (status === "ok") return "var(--color-success-text)";
  return "var(--text-tertiary)";
}

export function BudgetBackendStatusBadge({ status }: { status: string }) {
  const meta = budgetStatusFromBackend(status);
  return (
    <span
      className="text-xs font-semibold inline-flex items-center gap-1.5"
      style={{ color: budgetStatusColorFromBackend(status) }}
    >
      <SymbolicIcon name={meta.icon} size={12} />
      {meta.label}
    </span>
  );
}

export function BudgetStatusBadge({ pct }: { pct: number }) {
  const status = budgetStatusForPct(pct);
  return (
    <span
      className="text-xs font-semibold inline-flex items-center gap-1.5"
      style={{ color: status.textColor }}
    >
      <SymbolicIcon name={status.icon} size={12} />
      {status.label}
    </span>
  );
}
