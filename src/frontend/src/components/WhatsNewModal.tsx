import { useState } from "react";
import SymbolicIcon from "./SymbolicIcon";
import Dialog from "./ui/Dialog";
import { CHANGES, LATEST_VERSION } from "../data/changes";

// Set this to false to hide the "What's New" modal for all users
// Re-enable by setting to true when you want to show it
const SHOW_WHATS_NEW = true;

interface WhatsNewModalProps {
  onClose: (dontRemind?: boolean) => void;
}

function WhatsNewModal({ onClose }: WhatsNewModalProps) {
  const latestVersion = CHANGES[0];
  const [dontRemind, setDontRemind] = useState(false);

  if (!SHOW_WHATS_NEW || !latestVersion) return null;

  return (
    <Dialog
      isOpen
      onClose={() => onClose()}
      title="Novedades"
      description={`${latestVersion.version} — ${latestVersion.title}`}
      closeLabel="Cerrar novedades"
      size="lg"
      footer={
        <div className="flex flex-col gap-3">
          <label className="flex min-h-11 cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={dontRemind}
              onChange={(event) => setDontRemind(event.target.checked)}
              className="h-4 w-4 rounded border-[var(--border-color)]"
            />
            <span className="text-xs text-[var(--text-tertiary)]">No recordarme esta versión</span>
          </label>
          <button
            type="button"
            onClick={() => onClose(dontRemind)}
            className="gnome-btn-primary w-full text-sm"
          >
            Entendido
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-lg bg-[var(--color-primary)]/10 p-3">
          <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-[var(--color-primary)]/15 text-[var(--color-primary-strong)]">
            <SymbolicIcon name="sparkles" size={18} />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              {latestVersion.version}
            </p>
            <p className="text-xs text-[var(--text-secondary)]">{latestVersion.title}</p>
          </div>
        </div>

        {latestVersion.features.map((feature, index) => (
          <div key={index} className="flex items-start gap-3">
            <div
              className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg"
              style={{ backgroundColor: feature.color + "15" }}
            >
              <SymbolicIcon name={feature.icon} size={18} />
            </div>
            <div>
              <p className="text-sm font-semibold text-[var(--text-primary)]">{feature.title}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                {feature.description}
              </p>
            </div>
          </div>
        ))}

        <div className="border-t border-[var(--border-color)] pt-4">
          <a
            href={`/changes/${LATEST_VERSION}`}
            className="text-sm font-medium text-[var(--color-primary-strong)] hover:underline"
          >
            Ver cambios →
          </a>
        </div>
      </div>
    </Dialog>
  );
}

export default WhatsNewModal;
export { SHOW_WHATS_NEW };
