import { useState, useEffect, Suspense, lazy } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ExpenseModal } from "../components/ExpenseModals";
import { createExpense, getStoredToken } from "../api/client";
import { APP_NAME } from "../config";
import { hapticLight, hideBackButton } from "../services/telegramWebApp";
import { useTheme } from "../context/ThemeContext";
import SymbolicIcon from "../components/SymbolicIcon";
import type { IconName } from "../components/SymbolicIcon";
import type { ExpenseCreate } from "../types";

type Tab = "summary" | "budget" | "upcoming";

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: "summary", label: "Resumen", icon: "home" },
  { id: "budget", label: "Presupuesto", icon: "chart-donut" },
  { id: "upcoming", label: "Próximos", icon: "installments" },
];

const QuickSummary = lazy(() => import("../pages/quick/QuickSummary"));
const QuickBudget = lazy(() => import("../pages/quick/QuickBudget"));
const QuickUpcoming = lazy(() => import("../pages/quick/QuickUpcoming"));

function TelegramLinkPrompt() {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="w-16 h-16 rounded-full bg-[var(--color-primary)]/10 flex items-center justify-center mb-4">
        <SymbolicIcon name="telegram" size={32} className="text-[var(--color-primary)]" />
      </div>
      <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-2">Hola 👋</h2>
      <p className="text-sm text-[var(--text-secondary)] mb-6 max-w-xs">
        Para usar {APP_NAME} desde Telegram, iniciá sesión o creá tu cuenta en la plataforma.
        Después volvé al bot y mandá /start.
      </p>
      <button
        onClick={() => {
          window.location.href = "/login";
        }}
        className="min-h-11 px-6 py-2.5 rounded-full bg-[var(--color-primary)] text-[var(--color-on-primary)] text-sm font-medium active:scale-95 transition-transform"
      >
        Abrir {APP_NAME}
      </button>
      <p className="text-xs text-[var(--text-tertiary)] mt-4 max-w-xs">
        Si ya vinculaste tu cuenta, cerrá esta Mini App y volvé a abrirla desde el bot.
      </p>
    </div>
  );
}

function TabContent({ tab }: { tab: Tab }) {
  switch (tab) {
    case "summary":
      return <QuickSummary />;
    case "budget":
      return <QuickBudget />;
    case "upcoming":
      return <QuickUpcoming />;
  }
}

export default function QuickViewLayout({ onSwitchToFull }: { onSwitchToFull: () => void }) {
  const [activeTab, setActiveTab] = useState<Tab>("summary");
  const [newExpenseOpen, setNewExpenseOpen] = useState(false);
  const queryClient = useQueryClient();
  const isAuthenticated = !!getStoredToken();
  const { theme, toggleTheme } = useTheme();
  const appInitial = APP_NAME.trim().charAt(0).toUpperCase();

  const createMut = useMutation({
    mutationFn: (data: ExpenseCreate) => createExpense(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["expenses"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["installments"] });
      queryClient.invalidateQueries({ queryKey: ["installments-monthly-load"] });
      queryClient.invalidateQueries({ queryKey: ["scheduled-expenses"] });
    },
  });

  useEffect(() => {
    hideBackButton();
  }, []);

  const handleTabChange = (tab: Tab) => {
    hapticLight();
    setActiveTab(tab);
  };

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[var(--color-base)]">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-[var(--color-base)] border-b border-[var(--border-color)]">
        <div className="flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-[var(--color-primary)] flex items-center justify-center text-[var(--color-on-primary)] text-sm font-bold">
              {appInitial}
            </div>
            <span className="text-sm font-semibold text-[var(--text-primary)]">{APP_NAME}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={toggleTheme}
              className="min-h-11 min-w-11 p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--color-base-alt)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]/40"
              aria-label={theme === "dark" ? "Modo claro" : "Modo oscuro"}
            >
              <SymbolicIcon name={theme === "dark" ? "sun" : "moon"} size={16} />
            </button>
            <button
              onClick={onSwitchToFull}
              className="min-h-11 text-xs font-medium px-3 py-1.5 rounded-full border border-[var(--border-color)] text-[var(--text-secondary)] hover:bg-[var(--color-base-alt)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]/40"
            >
              Plataforma completa
            </button>
          </div>
        </div>
      </header>

      {/* Content */}
      <main
        id="quick-tabpanel"
        role="tabpanel"
        aria-labelledby={`quick-tab-${activeTab}`}
        className="flex-1 overflow-y-auto pb-safe"
      >
        {!isAuthenticated ? (
          <TelegramLinkPrompt />
        ) : (
          <Suspense
            fallback={
              <div className="flex items-center justify-center py-20 text-[var(--text-secondary)] text-sm">
                Cargando...
              </div>
            }
          >
            <TabContent tab={activeTab} />
          </Suspense>
        )}
      </main>

      {/* FAB — only when authenticated */}
      {isAuthenticated && (
        <button
          onClick={() => setNewExpenseOpen(true)}
          className="fixed bottom-20 right-4 z-50 w-14 h-14 rounded-full bg-[var(--color-primary)] text-[var(--color-on-primary)] shadow-lg flex items-center justify-center text-2xl font-light active:scale-95 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]/40"
          aria-label="Agregar gasto"
        >
          +
        </button>
      )}

      {/* Bottom tabs */}
      <nav
        className="sticky bottom-0 z-40 bg-[var(--color-base)] border-t border-[var(--border-color)] pb-safe"
        aria-label="Vistas rápidas"
      >
        <div className="flex items-center justify-around px-2 py-2" role="tablist">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              id={`quick-tab-${tab.id}`}
              role="tab"
              aria-selected={activeTab === tab.id}
              aria-controls="quick-tabpanel"
              onClick={() => handleTabChange(tab.id)}
              className={`flex min-h-11 flex-col items-center gap-0.5 px-4 py-1.5 rounded-full text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]/40 ${
                activeTab === tab.id
                  ? "bg-[var(--color-primary)] text-[var(--color-on-primary)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--color-base-alt)]"
              }`}
            >
              <span className="text-base">
                <SymbolicIcon name={tab.icon} size={18} />
              </span>
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </nav>

      {/* Expense modal — only when authenticated */}
      {isAuthenticated && newExpenseOpen && (
        <ExpenseModal
          onClose={() => setNewExpenseOpen(false)}
          onSave={async (data) => {
            await createMut.mutateAsync(data);
          }}
          saveError={createMut.error?.message ?? null}
          isSaving={createMut.isPending}
        />
      )}
    </div>
  );
}
