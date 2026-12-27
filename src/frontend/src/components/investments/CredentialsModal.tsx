import { useState } from "react";
import { deleteBrokerSettings, putSetting } from "../../api/client";
import Dialog from "../ui/Dialog";

export function CredentialsModal({
  settings,
  onClose,
  onSaved,
}: {
  settings: Record<string, string | boolean>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const iolOk = settings.iol_configured === "true" || settings.iol_configured === true;
  const ppiOk = settings.ppi_configured === "true" || settings.ppi_configured === true;

  const [iolUser, setIolUser] = useState("");
  const [iolPass, setIolPass] = useState("");
  const [ppiKey, setPpiKey] = useState("");
  const [ppiSec, setPpiSec] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const pairs: [string, string][] = [];
      if (iolUser) pairs.push(["iol_username", iolUser]);
      if (iolPass) pairs.push(["iol_password", iolPass]);
      if (ppiKey) pairs.push(["ppi_api_key", ppiKey]);
      if (ppiSec) pairs.push(["ppi_api_secret", ppiSec]);
      await Promise.all(pairs.map(([k, v]) => putSetting(k, v)));
      setSaved(true);
      setIolUser("");
      setIolPass("");
      setPpiKey("");
      setPpiSec("");
      onSaved();
    } catch (err: any) {
      setError(err?.response?.data?.detail ?? "Error al guardar credenciales");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBroker = async (broker: string) => {
    setSaving(true);
    setError(null);
    try {
      await deleteBrokerSettings(broker);
      setConfirmDelete(null);
      setSaved(true);
      onSaved();
    } catch (err: any) {
      setError(err?.response?.data?.detail ?? "Error al borrar configuración");
    } finally {
      setSaving(false);
    }
  };

  const hasChanges = iolUser || iolPass || ppiKey || ppiSec;

  return (
    <Dialog
      isOpen
      onClose={onClose}
      title="Configuración de brokers"
      size="md"
      closeLabel="Cerrar configuración"
      footer={
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="gnome-btn-secondary flex-1">
            Cerrar
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!hasChanges || saving}
            className="gnome-btn-primary flex-1 disabled:opacity-40"
          >
            {saving ? "Guardando..." : "Guardar"}
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        {saved && (
          <div className="bg-success/10 border border-success/30 rounded-lg px-3 py-2 text-xs text-[var(--color-success-text)] font-medium">
            ✓ Credenciales guardadas correctamente
          </div>
        )}
        {error && (
          <div className="bg-danger/10 border border-danger/30 rounded-lg px-3 py-2 text-xs text-[var(--color-danger-text)] font-medium">
            ✗ {error}
          </div>
        )}

        {/* IOL */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-tertiary uppercase tracking-wider">
              InvertirOnline
            </p>
            <div className="flex items-center gap-2">
              <span
                className={`text-xs font-medium ${iolOk ? "text-[var(--color-success-text)]" : "text-tertiary"}`}
              >
                {iolOk ? "✓ configurado" : "✗ sin credenciales"}
              </span>
              {iolOk && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete("iol")}
                  aria-label="Borrar credenciales de InvertirOnline"
                  className="inline-flex min-h-8 items-center rounded border border-[var(--color-danger)]/30 px-2.5 text-xs font-medium text-[var(--color-danger-text)] transition-colors hover:bg-[var(--color-danger)]/10"
                >
                  ✕ Borrar
                </button>
              )}
            </div>
          </div>
          <input
            type="email"
            value={iolUser}
            onChange={(e) => setIolUser(e.target.value)}
            placeholder={iolOk ? "Usuario (dejar vacío para no cambiar)" : "usuario@email.com"}
            className="w-full input text-sm"
            autoComplete="off"
          />
          <input
            type="password"
            value={iolPass}
            onChange={(e) => setIolPass(e.target.value)}
            placeholder={iolOk ? "Contraseña (dejar vacío para no cambiar)" : "Contraseña"}
            className="w-full input text-sm"
            autoComplete="new-password"
          />
        </div>

        {/* PPI */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-tertiary uppercase tracking-wider">
              Portfolio Personal
            </p>
            <div className="flex items-center gap-2">
              <span
                className={`text-xs font-medium ${ppiOk ? "text-[var(--color-success-text)]" : "text-tertiary"}`}
              >
                {ppiOk ? "✓ configurado" : "✗ sin credenciales"}
              </span>
              {ppiOk && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete("ppi")}
                  aria-label="Borrar credenciales de Portfolio Personal"
                  className="inline-flex min-h-8 items-center rounded border border-[var(--color-danger)]/30 px-2.5 text-xs font-medium text-[var(--color-danger-text)] transition-colors hover:bg-[var(--color-danger)]/10"
                >
                  ✕ Borrar
                </button>
              )}
            </div>
          </div>
          <input
            type="password"
            value={ppiKey}
            onChange={(e) => setPpiKey(e.target.value)}
            placeholder={ppiOk ? "API Key (dejar vacío para no cambiar)" : "API Key"}
            className="w-full input text-sm"
            autoComplete="new-password"
          />
          <input
            type="password"
            value={ppiSec}
            onChange={(e) => setPpiSec(e.target.value)}
            placeholder={ppiOk ? "API Secret (dejar vacío para no cambiar)" : "API Secret"}
            className="w-full input text-sm"
            autoComplete="new-password"
          />
        </div>
      </div>

      {/* Delete confirmation dialog */}
      {confirmDelete && (
        <div className="absolute inset-0 bg-black/50 rounded-lg flex items-center justify-center z-10">
          <div className="card p-5 mx-4 max-w-sm space-y-4">
            <p className="text-sm text-[var(--text-primary)] font-medium">
              ¿Borrar configuración de {confirmDelete === "iol" ? "IOL" : "PPI"}?
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              Se eliminarán las credenciales y todos los inversiones de este broker. Esta acción no
              se puede deshacer.
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="gnome-btn-secondary flex-1"
                disabled={saving}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleDeleteBroker(confirmDelete)}
                className="gnome-btn-danger flex-1"
                disabled={saving}
              >
                {saving ? "Borrando..." : "Borrar todo"}
              </button>
            </div>
          </div>
        </div>
      )}
    </Dialog>
  );
}
