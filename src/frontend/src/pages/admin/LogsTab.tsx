import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getAuditLogs, getLoginErrors } from "../../api/client";
import type { AuditLogEntry, LoginErrorsResponse } from "../../types";
import PlatformLogsSection from "./PlatformLogsSection";

export default function LogsTab() {
  const [actionFilter, setActionFilter] = useState<string[]>([]);
  const [userIdFilter, setUserIdFilter] = useState("");
  const [page, setPage] = useState(1);

  const toggleAction = (action: string) => {
    setActionFilter((prev) =>
      prev.includes(action) ? prev.filter((a) => a !== action) : [...prev, action],
    );
    setPage(1);
  };

  const { data: logsData, isLoading: logsLoading } = useQuery({
    queryKey: ["admin-logs", actionFilter, userIdFilter, page],
    queryFn: () =>
      getAuditLogs({
        action: actionFilter.length > 0 ? actionFilter.join(",") : undefined,
        user_id: userIdFilter ? Number(userIdFilter) : undefined,
        page,
        per_page: 100,
      }),
  });

  const { data: errorsData } = useQuery({
    queryKey: ["admin-login-errors"],
    queryFn: () => getLoginErrors({ days: 30 }),
  });

  const logs: AuditLogEntry[] = logsData?.logs ?? [];
  const errors: LoginErrorsResponse = errorsData ?? {
    by_user: [],
    by_ip: [],
    blocked_accounts: [],
    redis_lockouts: [],
  };

  return (
    <div className="space-y-6">
      {/* Login errors summary */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="card p-4">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-2">
            Top usuarios con intentos fallidos
          </h3>
          {errors.by_user.length === 0 ? (
            <p className="text-xs text-[var(--text-tertiary)]">Sin intentos fallidos</p>
          ) : (
            <div className="space-y-1">
              {errors.by_user.slice(0, 10).map((u) => (
                <div key={u.user_id} className="flex items-center justify-between text-xs">
                  <span>{u.email || `User #${u.user_id}`}</span>
                  <span className="text-[var(--color-danger)] font-medium">{u.count} fails</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card p-4">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-2">
            Top IPs con intentos fallidos
          </h3>
          {errors.by_ip.length === 0 ? (
            <p className="text-xs text-[var(--text-tertiary)]">Sin intentos fallidos</p>
          ) : (
            <div className="space-y-1">
              {errors.by_ip.slice(0, 10).map((ip, i) => (
                <div key={i} className="flex items-center justify-between text-xs">
                  <span className="font-mono">{ip.ip_address}</span>
                  <span className="text-[var(--color-danger)] font-medium">{ip.count} fails</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card p-4">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-2">
            Cuentas bloqueadas (admin)
          </h3>
          {errors.blocked_accounts.length === 0 ? (
            <p className="text-xs text-[var(--text-tertiary)]">Sin cuentas bloqueadas</p>
          ) : (
            <div className="space-y-1">
              {errors.blocked_accounts.map((u) => (
                <div key={u.id} className="flex items-center justify-between text-xs">
                  <span>{u.email}</span>
                  <span className="text-[var(--text-tertiary)]">
                    {u.blocked_reason || "Sin razón"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card p-4">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-2">
            Locks Redis activos
          </h3>
          {errors.redis_lockouts.length === 0 ? (
            <p className="text-xs text-[var(--text-tertiary)]">Sin locks activos</p>
          ) : (
            <div className="space-y-1">
              {errors.redis_lockouts.map((u) => (
                <div key={u.user_id} className="flex items-center justify-between text-xs">
                  <span>{u.email || `User #${u.user_id}`}</span>
                  <span className="text-orange-500">{u.ttl_seconds}s</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Audit logs table */}
      <div className="card p-4">
        <div className="flex items-center gap-3 mb-3 flex-wrap">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">Logs de Auditoría</h3>

          <div className="flex gap-1">
            {[
              { key: "login_failed", label: "login_failed", color: "red" },
              { key: "login_success", label: "login_success", color: "green" },
              { key: "register", label: "register", color: "blue" },
              { key: "mfa_failed", label: "mfa_failed", color: "red" },
              { key: "password_changed", label: "password_changed", color: "green" },
              { key: "account_deleted", label: "account_deleted", color: "red" },
            ].map(({ key, label, color }) => {
              const isActive = actionFilter.length === 0 || actionFilter.includes(key);
              const colorClasses =
                color === "red"
                  ? isActive
                    ? "bg-[var(--gnome-red-1)] text-[var(--gnome-red-5)] border-[var(--gnome-red-3)]"
                    : "bg-transparent text-[var(--text-tertiary)] border-[var(--border-color)]"
                  : color === "green"
                    ? isActive
                      ? "bg-[var(--gnome-green-1)] text-[var(--gnome-green-5)] border-[var(--gnome-green-3)]"
                      : "bg-transparent text-[var(--text-tertiary)] border-[var(--border-color)]"
                    : isActive
                      ? "bg-[var(--gnome-blue-1)] text-[var(--gnome-blue-5)] border-[var(--gnome-blue-3)]"
                      : "bg-transparent text-[var(--text-tertiary)] border-[var(--border-color)]";
              return (
                <button
                  key={key}
                  onClick={() => toggleAction(key)}
                  className={`text-xs px-2 py-1 rounded-full border font-medium transition-colors ${colorClasses}`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <input
            type="number"
            placeholder="User ID"
            value={userIdFilter}
            onChange={(e) => {
              setUserIdFilter(e.target.value);
              setPage(1);
            }}
            className="input text-xs w-24"
          />
        </div>

        {logsLoading ? (
          <p className="text-[var(--text-tertiary)] text-xs">Cargando...</p>
        ) : (
          <div className="overflow-x-auto max-h-96 overflow-y-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--border-color)]">
                  <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">
                    Fecha
                  </th>
                  <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">
                    Usuario
                  </th>
                  <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">
                    Acción
                  </th>
                  <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">
                    IP
                  </th>
                  <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">
                    Detalles
                  </th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => {
                  const isFailed = ["login_failed", "mfa_failed", "account_deleted"].includes(
                    log.action,
                  );
                  const isSuccess = ["login_success", "password_changed"].includes(log.action);
                  const isRegister = log.action === "register";
                  return (
                    <tr
                      key={log.id}
                      className="border-b border-[var(--border-color)] hover:bg-[var(--color-base-alt)]"
                    >
                      <td className="py-1.5 px-2 text-[var(--text-tertiary)] whitespace-nowrap">
                        {new Date(log.created_at).toLocaleString("es-AR")}
                      </td>
                      <td className="py-1.5 px-2">{log.user_email || `#${log.user_id}`}</td>
                      <td className="py-1.5 px-2 font-medium">
                        <span
                          className={`text-xs px-1.5 py-0.5 rounded ${
                            isFailed
                              ? "bg-[var(--gnome-red-1)] text-[var(--gnome-red-5)]"
                              : isSuccess
                                ? "bg-[var(--gnome-green-1)] text-[var(--gnome-green-5)]"
                                : isRegister
                                  ? "bg-[var(--gnome-blue-1)] text-[var(--gnome-blue-5)]"
                                  : "text-[var(--text-secondary)]"
                          }`}
                        >
                          {log.action}
                        </span>
                      </td>
                      <td className="py-1.5 px-2 font-mono">{log.ip_address || "-"}</td>
                      <td className="py-1.5 px-2 text-[var(--text-tertiary)] truncate max-w-xs">
                        {log.details || ""}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center gap-2 mt-3">
          <button
            onClick={() => setPage(Math.max(1, page - 1))}
            disabled={page === 1}
            className="gnome-btn-secondary-round text-xs"
          >
            Anterior
          </button>
          <span className="text-xs text-[var(--text-tertiary)]">Página {page}</span>
          <button
            onClick={() => setPage(page + 1)}
            disabled={logs.length < 100}
            className="gnome-btn-secondary-round text-xs"
          >
            Siguiente
          </button>
        </div>
      </div>

      {/* Platform logs */}
      <PlatformLogsSection />
    </div>
  );
}
