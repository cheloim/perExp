import { useState } from "react";
import QueryState, { QueryErrorBanner } from "../../components/ui/QueryState";
import { SkeletonRow } from "../../components/ui/Skeleton";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { useStepUp } from "../../context/StepUpContext";
import { useAdminUsers } from "../../hooks/useAdminUsers";
import UserDetailModal from "./UserDetailModal";

export default function UsersTab() {
  const { requireStepUp } = useStepUp();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selectedUser, setSelectedUser] = useState<number | null>(null);
  const [blockDialog, setBlockDialog] = useState<{ id: number; email: string } | null>(null);
  const [blockReason, setBlockReason] = useState("");
  const [notifyDialog, setNotifyDialog] = useState<{ id: number; email: string } | null>(null);
  const [notifyTitle, setNotifyTitle] = useState("");
  const [notifyBody, setNotifyBody] = useState("");

  const {
    users,
    total,
    isLoading,
    isError,
    refetch,
    blockMut,
    unblockMut,
    toggleAdminMut,
    impersonateMut,
    notifyMut,
    unlockMut,
  } = useAdminUsers(search, page, () => {
    setNotifyDialog(null);
    setNotifyTitle("");
    setNotifyBody("");
  });

  if (isError && users.length === 0 && !isLoading) {
    return (
      <QueryState
        isError
        hasData={false}
        onRetry={refetch}
        errorMessage="No pudimos cargar los usuarios."
      >
        <div />
      </QueryState>
    );
  }

  return (
    <div>
      {isError && (
        <QueryErrorBanner
          message="No pudimos actualizar los usuarios. Mostramos los últimos datos disponibles."
          onRetry={refetch}
        />
      )}
      <div className="flex items-center gap-3 mb-4">
        <input
          type="text"
          placeholder="Buscar por email o nombre..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="input max-w-sm"
        />
        <span className="text-xs text-[var(--text-tertiary)]">{total} usuarios</span>
      </div>

      {isLoading ? (
        <div aria-label="Cargando usuarios">
          {Array.from({ length: 5 }).map((_, index) => (
            <SkeletonRow key={index} />
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--border-color)]">
                <th className="text-left py-2 px-3 text-[var(--text-tertiary)] font-medium">ID</th>
                <th className="text-left py-2 px-3 text-[var(--text-tertiary)] font-medium">
                  Nombre
                </th>
                <th className="text-left py-2 px-3 text-[var(--text-tertiary)] font-medium">
                  Email
                </th>
                <th className="text-left py-2 px-3 text-[var(--text-tertiary)] font-medium">
                  Estado
                </th>
                <th className="text-left py-2 px-3 text-[var(--text-tertiary)] font-medium">
                  Admin
                </th>
                <th className="text-left py-2 px-3 text-[var(--text-tertiary)] font-medium">
                  Telegram
                </th>
                <th className="text-left py-2 px-3 text-[var(--text-tertiary)] font-medium">MFA</th>
                <th className="text-left py-2 px-3 text-[var(--text-tertiary)] font-medium">
                  Proveedor
                </th>
                <th className="text-left py-2 px-3 text-[var(--text-tertiary)] font-medium">
                  Creado
                </th>
                <th className="text-left py-2 px-3 text-[var(--text-tertiary)] font-medium">
                  Acciones
                </th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr
                  key={u.id}
                  className="border-b border-[var(--border-color)] hover:bg-[var(--color-base-alt)]"
                >
                  <td className="py-2 px-3">{u.id}</td>
                  <td className="py-2 px-3">{u.full_name || "-"}</td>
                  <td className="py-2 px-3">{u.email}</td>
                  <td className="py-2 px-3">
                    {u.is_blocked ? (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--gnome-red-1)] text-[var(--gnome-red-5)]">
                        Bloqueado
                      </span>
                    ) : u.is_locked ? (
                      <div className="flex items-center gap-1">
                        <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--gnome-orange-1)] text-[var(--gnome-orange-5)]">
                          Lock ({u.lock_ttl}s)
                        </span>
                        <button
                          onClick={() => requireStepUp(() => unlockMut.mutate(u.id))}
                          className="text-xs px-1.5 py-0.5 rounded bg-[var(--gnome-green-1)] text-[var(--gnome-green-5)] hover:bg-[var(--gnome-green-2)]"
                          title="Desbloquear usuario"
                        >
                          ✓
                        </button>
                      </div>
                    ) : u.is_active ? (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--gnome-green-1)] text-[var(--gnome-green-5)]">
                        Activo
                      </span>
                    ) : (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--color-base-alt)] text-[var(--text-tertiary)]">
                        Inactivo
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-3">
                    {u.is_admin && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--gnome-purple-1)] text-[var(--gnome-purple-5)]">
                        Admin
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-3">
                    {u.telegram_connected ? (
                      <span className="text-[var(--color-success)]">✓</span>
                    ) : (
                      <span className="text-[var(--text-tertiary)]">-</span>
                    )}
                  </td>
                  <td className="py-2 px-3">
                    {u.mfa_enabled ? (
                      <span className="text-[var(--color-success)]">✓</span>
                    ) : (
                      <span className="text-[var(--text-tertiary)]">-</span>
                    )}
                  </td>
                  <td className="py-2 px-3">
                    {u.provider === "google" ? (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--gnome-blue-1)] text-[var(--gnome-blue-5)]">
                        Google
                      </span>
                    ) : (
                      <span className="text-xs text-[var(--text-tertiary)]">Email</span>
                    )}
                  </td>
                  <td className="py-2 px-3 text-xs text-[var(--text-tertiary)]">
                    {new Date(u.created_at).toLocaleDateString("es-AR")}
                  </td>
                  <td className="py-2 px-3">
                    <div className="flex gap-1 flex-wrap">
                      <button
                        onClick={() => setSelectedUser(u.id)}
                        className="text-xs px-2 py-1 rounded bg-[var(--color-base-alt)] hover:bg-[var(--border-color)]"
                      >
                        Ver
                      </button>
                      {u.is_blocked ? (
                        <button
                          onClick={() => {
                            if (confirm(`¿Desbloquear a ${u.email}?`))
                              requireStepUp(() => unblockMut.mutate(u.id));
                          }}
                          className="text-xs px-2 py-1 rounded bg-[var(--gnome-green-1)] text-[var(--gnome-green-5)] hover:bg-[var(--gnome-green-2)]"
                        >
                          Desbloquear
                        </button>
                      ) : (
                        <button
                          onClick={() => setBlockDialog({ id: u.id, email: u.email })}
                          className="text-xs px-2 py-1 rounded bg-[var(--gnome-red-1)] text-[var(--gnome-red-5)] hover:bg-[var(--gnome-red-2)]"
                        >
                          Bloquear
                        </button>
                      )}
                      <button
                        onClick={() => {
                          if (confirm(`¿Cambiar el rol de ${u.email}?`))
                            requireStepUp(() => toggleAdminMut.mutate(u.id));
                        }}
                        className="text-xs px-2 py-1 rounded bg-[var(--gnome-purple-1)] text-[var(--gnome-purple-5)] hover:bg-[var(--gnome-purple-2)]"
                      >
                        {u.is_admin ? "Quitar Admin" : "Hacer Admin"}
                      </button>
                      <button
                        onClick={() => {
                          if (confirm(`¿Solicitar impersonación de ${u.email}?`))
                            requireStepUp(() => impersonateMut.mutate(u.id));
                        }}
                        className="text-xs px-2 py-1 rounded bg-[var(--gnome-blue-1)] text-[var(--gnome-blue-5)] hover:bg-[var(--gnome-blue-2)]"
                      >
                        Impersonar
                      </button>
                      <button
                        onClick={() => setNotifyDialog({ id: u.id, email: u.email })}
                        className="text-xs px-2 py-1 rounded bg-[var(--color-base-alt)] hover:bg-[var(--border-color)]"
                      >
                        Notificar
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {total > 50 && (
        <div className="flex items-center gap-2 mt-4">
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
            disabled={page * 50 >= total}
            className="gnome-btn-secondary-round text-xs"
          >
            Siguiente
          </button>
        </div>
      )}

      {/* Block dialog */}
      {blockDialog && (
        <ConfirmDialog
          isOpen={true}
          title={`Bloquear ${blockDialog.email}`}
          message={
            <div>
              <p className="mb-2">¿Estás seguro? El usuario no podrá iniciar sesión.</p>
              <input
                type="text"
                placeholder="Razón del bloqueo..."
                value={blockReason}
                onChange={(e) => setBlockReason(e.target.value)}
                className="input w-full"
              />
            </div>
          }
          confirmLabel="Bloquear"
          variant="danger"
          onConfirm={() => {
            const target = { id: blockDialog.id, reason: blockReason };
            setBlockDialog(null);
            setBlockReason("");
            requireStepUp(() => blockMut.mutate(target));
          }}
          onCancel={() => {
            setBlockDialog(null);
            setBlockReason("");
          }}
        />
      )}

      {/* Notify dialog */}
      {notifyDialog && (
        <ConfirmDialog
          isOpen={true}
          title={`Notificar a ${notifyDialog.email}`}
          message={
            <div className="space-y-2">
              <input
                type="text"
                placeholder="Título..."
                value={notifyTitle}
                onChange={(e) => setNotifyTitle(e.target.value)}
                className="input w-full"
              />
              <textarea
                placeholder="Mensaje..."
                value={notifyBody}
                onChange={(e) => setNotifyBody(e.target.value)}
                className="input w-full"
                rows={3}
              />
            </div>
          }
          confirmLabel="Enviar"
          variant="primary"
          onConfirm={() => {
            notifyMut.mutate({ id: notifyDialog.id, title: notifyTitle, body: notifyBody });
          }}
          onCancel={() => {
            setNotifyDialog(null);
            setNotifyTitle("");
            setNotifyBody("");
          }}
        />
      )}

      {/* User detail modal */}
      {selectedUser && (
        <UserDetailModal userId={selectedUser} onClose={() => setSelectedUser(null)} />
      )}
    </div>
  );
}
