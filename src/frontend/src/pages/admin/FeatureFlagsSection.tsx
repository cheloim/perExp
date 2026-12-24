import { useStepUp } from "../../context/StepUpContext";
import { useAdminFeatureFlags } from "../../hooks/useAdminFeatureFlags";

export default function FeatureFlagsSection() {
  const { requireStepUp } = useStepUp();
  const { flags, updateFlagMut } = useAdminFeatureFlags();

  return (
    <div className="card p-4">
      <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-3">Feature Flags</h3>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-[var(--border-color)]">
              <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">
                Flag
              </th>
              <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">
                Descripción
              </th>
              <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">
                Override global
              </th>
            </tr>
          </thead>
          <tbody>
            {flags.map((f: any) => (
              <tr key={f.key} className="border-b border-[var(--border-color)]">
                <td className="py-2 px-2 font-mono">{f.label}</td>
                <td className="py-2 px-2 text-[var(--text-tertiary)]">{f.description}</td>
                <td className="py-2 px-2">
                  <div className="flex gap-1">
                    {[
                      {
                        value: "",
                        label: "Por defecto",
                        desc: "Respeta configuración por usuario",
                      },
                      { value: "on", label: "ON", desc: "Forzar habilitado para todos" },
                      { value: "off", label: "OFF", desc: "Forzar deshabilitado para todos" },
                    ].map((opt) => {
                      const isActive = f.global_override === opt.value;
                      return (
                        <button
                          key={opt.value}
                          onClick={() => {
                            if (confirm(`¿Forzar ${opt.label} en ${f.label}?`))
                              requireStepUp(() =>
                                updateFlagMut.mutate({ key: f.key, value: opt.value }),
                              );
                          }}
                          title={opt.desc}
                          className={`text-xs px-2.5 py-1 rounded-full border font-medium transition-colors ${
                            isActive
                              ? opt.value === "on"
                                ? "bg-[var(--gnome-green-1)] text-[var(--gnome-green-5)] border-[var(--gnome-green-3)]"
                                : opt.value === "off"
                                  ? "bg-[var(--gnome-red-1)] text-[var(--gnome-red-5)] border-[var(--gnome-red-3)]"
                                  : "bg-[var(--gnome-blue-1)] text-[var(--gnome-blue-5)] border-[var(--gnome-blue-3)]"
                              : "bg-transparent text-[var(--text-tertiary)] border-[var(--border-color)]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
