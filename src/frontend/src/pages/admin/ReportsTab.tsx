import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { deleteAdminReport, generateAllReports, getAdminReports } from "../../api/client";
import { useStepUp } from "../../context/StepUpContext";

export default function ReportsTab() {
  const queryClient = useQueryClient();
  const { requireStepUp } = useStepUp();
  const [userFilter, setUserFilter] = useState("");
  const [monthFilter, setMonthFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [generateMonth, setGenerateMonth] = useState("");
  const [generating, setGenerating] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["admin-reports", userFilter, monthFilter, statusFilter],
    queryFn: () =>
      getAdminReports({
        user_id: userFilter ? Number(userFilter) : undefined,
        month: monthFilter || undefined,
        status: statusFilter || undefined,
      }),
  });

  const deleteMut = useMutation({
    mutationFn: (id: number) => deleteAdminReport(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-reports"] }),
  });

  const handleGenerateAll = async () => {
    if (!generateMonth) return;
    setGenerating(true);
    try {
      const result = await generateAllReports(generateMonth);
      alert(`Reportes encolados: ${result.created} para ${generateMonth}`);
      queryClient.invalidateQueries({ queryKey: ["admin-reports"] });
    } catch (e: any) {
      alert(`Error: ${e.response?.data?.detail || e.message}`);
    } finally {
      setGenerating(false);
    }
  };

  const reports = data?.reports ?? [];

  return (
    <div className="card p-4">
      <div className="flex items-center gap-3 mb-4">
        <input
          type="number"
          placeholder="User ID"
          value={userFilter}
          onChange={(e) => setUserFilter(e.target.value)}
          className="input text-xs w-24"
        />
        <input
          type="month"
          value={monthFilter}
          onChange={(e) => setMonthFilter(e.target.value)}
          className="input text-xs"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="input text-xs"
        >
          <option value="">Todos</option>
          <option value="PENDING">Pendiente</option>
          <option value="READY">Listo</option>
          <option value="FAILED">Error</option>
        </select>

        <div className="ml-auto flex items-center gap-2">
          <input
            type="month"
            value={generateMonth}
            onChange={(e) => setGenerateMonth(e.target.value)}
            className="input text-xs"
            placeholder="Mes a generar"
          />
          <button
            onClick={handleGenerateAll}
            disabled={!generateMonth || generating}
            className="gnome-btn-primary-round text-xs"
          >
            {generating ? "Generando..." : "Generar para todos"}
          </button>
        </div>
      </div>

      {isLoading ? (
        <p className="text-[var(--text-tertiary)] text-xs">Cargando...</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[var(--border-color)]">
                <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">
                  ID
                </th>
                <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">
                  Usuario
                </th>
                <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">
                  Mes
                </th>
                <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">
                  Estado
                </th>
                <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">
                  Creado
                </th>
                <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">
                  Generado
                </th>
                <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">
                  PNG
                </th>
                <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">
                  Acciones
                </th>
              </tr>
            </thead>
            <tbody>
              {reports.map((r: any) => (
                <tr
                  key={r.id}
                  className="border-b border-[var(--border-color)] hover:bg-[var(--color-base-alt)]"
                >
                  <td className="py-1.5 px-2">{r.id}</td>
                  <td className="py-1.5 px-2">{r.user_email || `#${r.user_id}`}</td>
                  <td className="py-1.5 px-2">{r.month}</td>
                  <td className="py-1.5 px-2">
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full ${
                        r.status === "READY"
                          ? "bg-[var(--gnome-green-1)] text-[var(--gnome-green-5)]"
                          : r.status === "FAILED"
                            ? "bg-[var(--gnome-red-1)] text-[var(--gnome-red-5)]"
                            : "bg-[var(--gnome-orange-1)] text-[var(--gnome-orange-5)]"
                      }`}
                    >
                      {r.status}
                    </span>
                  </td>
                  <td className="py-1.5 px-2 text-[var(--text-tertiary)]">
                    {new Date(r.created_at).toLocaleDateString("es-AR")}
                  </td>
                  <td className="py-1.5 px-2 text-[var(--text-tertiary)]">
                    {r.generated_at ? new Date(r.generated_at).toLocaleDateString("es-AR") : "-"}
                  </td>
                  <td className="py-1.5 px-2">{r.has_png ? "✓" : "-"}</td>
                  <td className="py-1.5 px-2">
                    <button
                      onClick={() => {
                        if (confirm("¿Eliminar este reporte?"))
                          requireStepUp(() => deleteMut.mutate(r.id));
                      }}
                      className="text-xs px-2 py-1 rounded bg-[var(--gnome-red-1)] text-[var(--gnome-red-5)] hover:bg-[var(--gnome-red-2)]"
                    >
                      Eliminar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
