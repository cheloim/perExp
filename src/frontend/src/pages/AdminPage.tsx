import { useState } from "react";
import CategorizationReviewTab from "./admin/CategorizationReviewTab";
import LogsTab from "./admin/LogsTab";
import MetricsTab from "./admin/MetricsTab";
import ReportsTab from "./admin/ReportsTab";
import SystemTab from "./admin/SystemTab";
import UsersTab from "./admin/UsersTab";
import { StepUpProvider } from "../context/StepUpContext";

type Tab = "users" | "logs" | "reports" | "system" | "metrics" | "categorization";

const TAB_LABELS: Record<Tab, string> = {
  users: "Usuarios",
  logs: "Logs & Seguridad",
  reports: "Reportes",
  system: "Sistema",
  metrics: "Métricas",
  categorization: "Categorización",
};

const TABS = Object.keys(TAB_LABELS) as Tab[];

export default function AdminPage() {
  const [tab, setTab] = useState<Tab>("users");

  if (window.innerWidth < 1024) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <p className="text-[var(--text-secondary)] text-lg">
          Panel de administración solo disponible en desktop.
        </p>
      </div>
    );
  }

  return (
    <StepUpProvider>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold text-[var(--text-primary)]">
            Panel de Administración
          </h1>
        </div>

        <nav className="flex gap-1 border-b border-[var(--border-color)]">
          {TABS.map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                tab === t
                  ? "border-[var(--color-primary)] text-[var(--color-primary-strong)]"
                  : "border-transparent text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]"
              }`}
            >
              {TAB_LABELS[t]}
            </button>
          ))}
        </nav>

        {tab === "users" && <UsersTab />}
        {tab === "logs" && <LogsTab />}
        {tab === "reports" && <ReportsTab />}
        {tab === "system" && <SystemTab />}
        {tab === "metrics" && <MetricsTab />}
        {tab === "categorization" && <CategorizationReviewTab />}
      </div>
    </StepUpProvider>
  );
}
