import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  cleanupAuditLogs,
  getAdminSettings,
  getSystemHealth,
  getTaskStatus,
  runTask,
  updateAdminSetting,
} from "../../api/client";
import { useStepUp } from "../../context/StepUpContext";
import { useAdminUvaRate } from "../../hooks/useAdminUvaRate";
import { formatMoney } from "../../utils/money";
import FeatureFlagsSection from "./FeatureFlagsSection";

export default function SystemTab() {
  const queryClient = useQueryClient();
  const { requireStepUp } = useStepUp();
  const [editingSetting, setEditingSetting] = useState<{ key: string; value: string } | null>(null);
  const [editValue, setEditValue] = useState("");
  const [taskRunStates, setTaskRunStates] = useState<
    Record<string, "idle" | "running" | "done" | "error">
  >({});

  const { data: health } = useQuery({
    queryKey: ["admin-health"],
    queryFn: getSystemHealth,
    refetchInterval: 30000,
  });

  const { data: tasks } = useQuery({
    queryKey: ["admin-tasks"],
    queryFn: getTaskStatus,
  });

  const { data: settingsData } = useQuery({
    queryKey: ["admin-settings"],
    queryFn: getAdminSettings,
  });

  const { uva, uvaLoading, uvaError, uvaMessage, refreshUvaMut } = useAdminUvaRate();

  const updateSettingMut = useMutation({
    mutationFn: ({ key, value }: { key: string; value: string }) => updateAdminSetting(key, value),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-settings"] });
      setEditingSetting(null);
    },
  });

  const cleanupMut = useMutation({
    mutationFn: cleanupAuditLogs,
    onSuccess: (data: any) => {
      alert(
        `Limpieza completada: ${data.audit_logs_deleted} logs, ${data.messages_deleted} mensajes eliminados.`,
      );
    },
  });

  const handleRunTask = async (taskName: string) => {
    setTaskRunStates((prev) => ({ ...prev, [taskName]: "running" }));
    try {
      await runTask(taskName);
      setTaskRunStates((prev) => ({ ...prev, [taskName]: "done" }));
      setTimeout(() => {
        setTaskRunStates((prev) => ({ ...prev, [taskName]: "idle" }));
      }, 3000);
    } catch {
      setTaskRunStates((prev) => ({ ...prev, [taskName]: "error" }));
      setTimeout(() => {
        setTaskRunStates((prev) => ({ ...prev, [taskName]: "idle" }));
      }, 3000);
    }
  };

  return (
    <div className="space-y-6">
      {/* Health */}
      <div className="grid grid-cols-3 gap-4">
        <div className="card p-4">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-2">Redis</h3>
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full ${
                health?.redis?.connected ? "bg-green-500" : "bg-red-500"
              }`}
            />
            <span className="text-sm">
              {health?.redis?.connected ? "Conectado" : "Desconectado"}
            </span>
            {health?.redis?.connected && (
              <span className="text-xs text-[var(--text-tertiary)]">
                {health.redis.latency_ms}ms
              </span>
            )}
          </div>
        </div>
        <div className="card p-4">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-2">Base de Datos</h3>
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full ${
                health?.database?.connected ? "bg-green-500" : "bg-red-500"
              }`}
            />
            <span className="text-sm">
              {health?.database?.connected ? "Conectada" : "Desconectada"}
            </span>
            {health?.database?.connected && (
              <span className="text-xs text-[var(--text-tertiary)]">
                {health.database.users_count} usuarios
              </span>
            )}
          </div>
        </div>
        <div className="card p-4">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-2">Celery</h3>
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full ${
                health?.celery?.worker_count > 0 ? "bg-green-500" : "bg-red-500"
              }`}
            />
            <span className="text-sm">{health?.celery?.worker_count ?? 0} workers</span>
          </div>
        </div>
      </div>

      {/* UVA value */}
      <div className="card p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-2">
              Valor UVA BCRA
            </h3>
            {uvaLoading ? (
              <p className="text-sm text-[var(--text-secondary)]">Consultando…</p>
            ) : uva ? (
              <p className="text-lg font-semibold text-[var(--text-primary)] tabular-nums">
                {formatMoney(uva.value)}
                <span className="ml-2 text-xs font-normal text-[var(--text-tertiary)]">
                  {uva.date}
                </span>
              </p>
            ) : (
              <p className="text-sm text-[var(--text-secondary)]">Sin valor cacheado</p>
            )}
            <p className="mt-1 text-xs text-[var(--text-tertiary)]">
              Se actualiza automáticamente el día 1 de cada mes. Este botón fuerza una consulta
              manual a BCRA.
            </p>
          </div>
          <button
            type="button"
            onClick={() => refreshUvaMut.mutate()}
            disabled={refreshUvaMut.isPending}
            className="gnome-btn-primary-strong text-sm disabled:opacity-50"
          >
            {refreshUvaMut.isPending ? "Actualizando…" : "Actualizar UVA"}
          </button>
        </div>
        {uvaMessage && (
          <p className="mt-3 text-xs text-[var(--text-secondary)]" role="status">
            {uvaMessage}
          </p>
        )}
        {uvaError && !uvaMessage && (
          <p className="mt-3 text-xs text-[var(--color-danger-text)]" role="alert">
            No hay valor UVA disponible. Probá actualizarlo manualmente.
          </p>
        )}
      </div>

      {/* Tasks */}
      <div className="card p-4">
        <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-3">
          Tareas Programadas
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[var(--border-color)]">
                <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">
                  Tarea
                </th>
                <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">
                  Última ejecución
                </th>
                <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium w-24">
                  Acciones
                </th>
              </tr>
            </thead>
            <tbody>
              {(tasks?.tasks ?? []).map((t: any) => {
                const state = taskRunStates[t.name] || "idle";
                return (
                  <tr key={t.name} className="border-b border-[var(--border-color)]">
                    <td className="py-1.5 px-2 font-mono">{t.name}</td>
                    <td className="py-1.5 px-2 text-[var(--text-tertiary)]">{t.last_run}</td>
                    <td className="py-1.5 px-2">
                      {state === "idle" && (
                        <button
                          onClick={() => handleRunTask(t.name)}
                          className="text-xs px-2 py-1 rounded bg-[var(--color-base-alt)] hover:bg-[var(--border-color)] text-[var(--text-primary)]"
                          title="Ejecutar tarea"
                        >
                          ▶ Ejecutar
                        </button>
                      )}
                      {state === "running" && (
                        <span className="text-xs text-[var(--color-primary-strong)] flex items-center gap-1">
                          <span className="animate-spin">⏳</span> Ejecutando...
                        </span>
                      )}
                      {state === "done" && (
                        <span className="text-xs text-[var(--color-success)] animate-pulse">
                          ✓ Ejecutado
                        </span>
                      )}
                      {state === "error" && (
                        <span className="text-xs text-[var(--color-danger)] animate-pulse">
                          ✗ Error
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Settings */}
      <div className="card p-4">
        <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-3">Settings</h3>
        <p className="text-xs text-[var(--text-tertiary)] mb-3">
          Las credenciales de brokers no se muestran ni se editan desde este panel.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[var(--border-color)]">
                <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">
                  Key
                </th>
                <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">
                  Value
                </th>
                <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">
                  Acciones
                </th>
              </tr>
            </thead>
            <tbody>
              {(settingsData?.settings ?? []).map((s: any) => (
                <tr key={s.key} className="border-b border-[var(--border-color)]">
                  <td className="py-1.5 px-2 font-mono">{s.key}</td>
                  <td className="py-1.5 px-2">
                    {editingSetting?.key === s.key ? (
                      <input
                        type="text"
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        className="input text-xs w-full"
                      />
                    ) : (
                      <span className="text-[var(--text-tertiary)] truncate max-w-xs block">
                        {s.value}
                      </span>
                    )}
                  </td>
                  <td className="py-1.5 px-2">
                    {editingSetting?.key === s.key ? (
                      <div className="flex gap-1">
                        <button
                          onClick={() => updateSettingMut.mutate({ key: s.key, value: editValue })}
                          className="text-xs px-2 py-1 rounded bg-[var(--gnome-green-1)] text-[var(--gnome-green-5)]"
                        >
                          Guardar
                        </button>
                        <button
                          onClick={() => setEditingSetting(null)}
                          className="text-xs px-2 py-1 rounded bg-[var(--color-base-alt)]"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => {
                          setEditingSetting(s);
                          setEditValue(s.value);
                        }}
                        className="text-xs px-2 py-1 rounded bg-[var(--color-base-alt)] hover:bg-[var(--border-color)]"
                      >
                        Editar
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Feature Flags */}
      <FeatureFlagsSection />

      {/* Cleanup */}
      <div className="card p-4">
        <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-3">Mantenimiento</h3>
        <button
          onClick={() => {
            if (confirm("¿Ejecutar limpieza de logs antiguos?"))
              requireStepUp(() => cleanupMut.mutate());
          }}
          className="gnome-btn-secondary-round text-xs"
        >
          Limpiar Audit Logs (90d) y Mensajes (45d)
        </button>
      </div>
    </div>
  );
}
