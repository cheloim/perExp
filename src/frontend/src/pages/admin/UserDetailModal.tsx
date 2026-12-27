import { useQuery } from "@tanstack/react-query";
import { getAdminUser } from "../../api/client";
import type { AuditLogEntry } from "../../types";

export default function UserDetailModal({
  userId,
  onClose,
}: {
  userId: number;
  onClose: () => void;
}) {
  const { data, isLoading } = useQuery({
    queryKey: ["admin-user", userId],
    queryFn: () => getAdminUser(userId),
  });

  if (isLoading)
    return (
      <div className="dialog-backdrop fixed inset-0 z-50 flex items-center justify-center">
        <div className="card p-6">Cargando...</div>
      </div>
    );
  if (!data) return null;

  const { user, stats, security, recent_audit_logs } = data;

  return (
    <div
      className="dialog-backdrop fixed inset-0 z-50 flex items-center justify-center"
      onClick={onClose}
    >
      <div
        className="card p-6 max-w-2xl w-full mx-4 max-h-[80vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">Usuario #{user.id}</h2>
          <button
            onClick={onClose}
            className="text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
          >
            ✕
          </button>
        </div>

        <div className="grid grid-cols-2 gap-4 mb-4">
          <div>
            <p className="text-xs text-[var(--text-tertiary)]">Nombre</p>
            <p className="text-sm">{user.full_name || "-"}</p>
          </div>
          <div>
            <p className="text-xs text-[var(--text-tertiary)]">Email</p>
            <p className="text-sm">{user.email}</p>
          </div>
          <div>
            <p className="text-xs text-[var(--text-tertiary)]">Estado</p>
            <p className="text-sm">
              {user.is_blocked ? "Bloqueado" : user.is_active ? "Activo" : "Inactivo"}
              {user.blocked_reason && ` (${user.blocked_reason})`}
            </p>
          </div>
          <div>
            <p className="text-xs text-[var(--text-tertiary)]">Admin</p>
            <p className="text-sm">{user.is_admin ? "Sí" : "No"}</p>
          </div>
          <div>
            <p className="text-xs text-[var(--text-tertiary)]">Proveedor</p>
            <p className="text-sm">{user.provider || "Email"}</p>
          </div>
          <div>
            <p className="text-xs text-[var(--text-tertiary)]">Creado</p>
            <p className="text-sm">{new Date(user.created_at).toLocaleString("es-AR")}</p>
          </div>
        </div>

        <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-2">Estadísticas</h3>
        <div className="grid grid-cols-5 gap-2 mb-4">
          {[
            { label: "Gastos", value: stats.expense_count },
            { label: "Tarjetas", value: stats.card_count },
            { label: "Cuentas", value: stats.account_count },
            { label: "Recurrentes", value: stats.recurring_count },
            { label: "Reportes", value: stats.report_count },
          ].map((s) => (
            <div key={s.label} className="card p-2 text-center">
              <p className="text-lg font-bold text-[var(--text-primary)]">{s.value}</p>
              <p className="text-xs text-[var(--text-tertiary)]">{s.label}</p>
            </div>
          ))}
        </div>

        <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-2">Seguridad</h3>
        <div className="mb-4">
          <p className="text-sm">
            Lock Redis: {security.is_locked ? `Sí (${security.lock_ttl}s)` : "No"}
          </p>
        </div>

        <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-2">Logs recientes</h3>
        <div className="space-y-1 max-h-40 overflow-y-auto">
          {recent_audit_logs.map((log: AuditLogEntry) => (
            <div key={log.id} className="flex items-center gap-2 text-xs">
              <span className="text-[var(--text-tertiary)] w-32 shrink-0">
                {new Date(log.created_at).toLocaleString("es-AR")}
              </span>
              <span
                className={
                  ["login_failed", "mfa_failed", "account_deleted"].includes(log.action)
                    ? "text-[var(--gnome-red-3)]"
                    : ["login_success", "password_changed"].includes(log.action)
                      ? "text-[var(--gnome-green-3)]"
                      : log.action === "register"
                        ? "text-[var(--gnome-blue-3)]"
                        : "text-[var(--text-secondary)]"
                }
              >
                {log.action}
              </span>
              {log.details && (
                <span className="text-[var(--text-tertiary)] truncate">{log.details}</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
