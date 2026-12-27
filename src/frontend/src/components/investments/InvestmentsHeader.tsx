import PageHeader from "../ui/PageHeader";
import type { SyncMessage } from "./types";

interface InvestmentsHeaderProps {
  portfolioPositionCount: number;
  activeBrokerCount: number;
  syncMsg: SyncMessage | null;
  showInUsd: boolean;
  onShowArs: () => void;
  onToggleUsd: () => void;
  usdLoading: boolean;
  settings: Record<string, string | boolean>;
  syncAllPending: boolean;
  onSyncAll: () => void;
  onOpenCredentials: () => void;
  onNewInvestment: () => void;
}

export function InvestmentsHeader({
  portfolioPositionCount,
  activeBrokerCount,
  syncMsg,
  showInUsd,
  onShowArs,
  onToggleUsd,
  usdLoading,
  settings,
  syncAllPending,
  onSyncAll,
  onOpenCredentials,
  onNewInvestment,
}: InvestmentsHeaderProps) {
  return (
    <div className="px-6 pt-6">
      <PageHeader
        title="Inversiones"
        subtitle={`Cartera consolidada · ${portfolioPositionCount} posiciones · ${activeBrokerCount} brokers`}
        badge={
          syncMsg ? (
            <span
              role="status"
              className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                syncMsg.ok
                  ? "bg-success/20 text-[var(--color-success-text)]"
                  : "bg-danger/20 text-[var(--color-danger-text)]"
              }`}
            >
              {syncMsg.text}
            </span>
          ) : undefined
        }
        actions={
          <>
            {/* ARS / USD display currency */}
            <div
              role="group"
              aria-label="Moneda"
              className="inline-flex items-center rounded-full border border-[var(--border-color)] bg-[var(--color-base-alt)] p-0.5"
            >
              <button
                type="button"
                aria-pressed={!showInUsd}
                onClick={onShowArs}
                className={`inline-flex min-h-[2.75rem] items-center rounded-full px-3 text-sm font-medium transition-colors ${
                  !showInUsd
                    ? "bg-[var(--color-primary)] text-[var(--color-on-primary)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                ARS
              </button>
              <button
                type="button"
                aria-pressed={showInUsd}
                onClick={() => {
                  if (!showInUsd) onToggleUsd();
                }}
                disabled={usdLoading}
                className={`inline-flex min-h-[2.75rem] items-center rounded-full px-3 text-sm font-medium transition-colors disabled:opacity-60 ${
                  showInUsd
                    ? "bg-[var(--color-primary)] text-[var(--color-on-primary)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {usdLoading ? <span className="animate-spin">↻</span> : "USD"}
              </button>
            </div>

            {/* Sync all brokers + manual prices */}
            <button
              onClick={onSyncAll}
              disabled={syncAllPending || (!settings.iol_configured && !settings.ppi_configured)}
              title={
                !settings.iol_configured && !settings.ppi_configured
                  ? "Configurá las credenciales primero"
                  : "Sincronizar brokers y actualizar precios"
              }
              className={`gnome-btn-secondary-round text-sm ${syncAllPending ? "opacity-60" : ""}`}
            >
              {syncAllPending ? <span className="animate-spin inline-block">↻</span> : "↻"}
              <span>Sincronizar</span>
            </button>

            <button
              onClick={onOpenCredentials}
              className="gnome-btn-secondary-round text-sm"
              title="Configurar credenciales"
            >
              <span className="text-base leading-none">⚙</span>
              <span>Config</span>
            </button>

            <button
              onClick={onNewInvestment}
              className="gnome-btn-primary-round w-full text-sm md:w-auto"
            >
              <span className="text-base leading-none">+</span>
              <span>Nueva inversión</span>
            </button>
          </>
        }
      />
    </div>
  );
}
