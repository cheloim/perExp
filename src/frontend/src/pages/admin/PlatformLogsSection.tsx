import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getPlatformLogs } from "../../api/client";
import type { PlatformLog } from "../../types";

export default function PlatformLogsSection() {
  const [levelFilter, setLevelFilter] = useState<string[]>([
    "INFO",
    "WARNING",
    "ERROR",
    "CRITICAL",
  ]);
  const [moduleFilter, setModuleFilter] = useState("");
  const [searchFilter, setSearchFilter] = useState("");
  const [page, setPage] = useState(1);

  const toggleLevel = (level: string) => {
    setLevelFilter((prev) =>
      prev.includes(level) ? prev.filter((l) => l !== level) : [...prev, level],
    );
    setPage(1);
  };

  const { data, isLoading } = useQuery({
    queryKey: ["admin-platform-logs", levelFilter, moduleFilter, searchFilter, page],
    queryFn: () =>
      getPlatformLogs({
        level: levelFilter.length > 0 ? levelFilter.join(",") : undefined,
        module: moduleFilter || undefined,
        search: searchFilter || undefined,
        page,
        per_page: 100,
      }),
  });

  const logs: PlatformLog[] = data?.logs ?? [];

  const LEVEL_COLORS: Record<string, { active: string; inactive: string }> = {
    INFO: {
      active: "bg-[var(--gnome-blue-1)] text-[var(--gnome-blue-5)] border-[var(--gnome-blue-3)]",
      inactive: "bg-transparent text-[var(--text-tertiary)] border-[var(--border-color)]",
    },
    WARNING: {
      active:
        "bg-[var(--gnome-orange-1)] text-[var(--gnome-orange-5)] border-[var(--gnome-orange-3)]",
      inactive: "bg-transparent text-[var(--text-tertiary)] border-[var(--border-color)]",
    },
    ERROR: {
      active: "bg-[var(--gnome-red-1)] text-[var(--gnome-red-5)] border-[var(--gnome-red-3)]",
      inactive: "bg-transparent text-[var(--text-tertiary)] border-[var(--border-color)]",
    },
    CRITICAL: {
      active: "bg-[var(--gnome-red-3)] text-white border-[var(--gnome-red-5)]",
      inactive: "bg-transparent text-[var(--text-tertiary)] border-[var(--border-color)]",
    },
  };

  const ROW_COLORS: Record<string, string> = {
    INFO: "",
    WARNING: "",
    ERROR: "text-[var(--gnome-red-3)]",
    CRITICAL: "bg-[var(--gnome-red-1)]/30",
  };

  return (
    <div className="card p-4">
      <div className="flex items-center gap-3 mb-3 flex-wrap">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">Logs de Plataforma</h3>

        <div className="flex gap-1">
          {(["INFO", "WARNING", "ERROR", "CRITICAL"] as const).map((level) => {
            const isActive = levelFilter.includes(level);
            const colors = LEVEL_COLORS[level];
            return (
              <button
                key={level}
                onClick={() => toggleLevel(level)}
                className={`text-xs px-2.5 py-1 rounded-full border font-medium transition-colors ${
                  isActive ? colors.active : colors.inactive
                }`}
              >
                {level}
              </button>
            );
          })}
        </div>

        <input
          type="text"
          placeholder="Módulo..."
          value={moduleFilter}
          onChange={(e) => {
            setModuleFilter(e.target.value);
            setPage(1);
          }}
          className="input text-xs w-32"
        />
        <input
          type="text"
          placeholder="Buscar mensaje..."
          value={searchFilter}
          onChange={(e) => {
            setSearchFilter(e.target.value);
            setPage(1);
          }}
          className="input text-xs w-48"
        />
        <span className="text-xs text-[var(--text-tertiary)]">{data?.total ?? 0} logs</span>
      </div>

      {isLoading ? (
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
                  Nivel
                </th>
                <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">
                  Módulo
                </th>
                <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">
                  Mensaje
                </th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr
                  key={log.id}
                  className={`border-b border-[var(--border-color)] hover:bg-[var(--color-base-alt)] ${
                    ROW_COLORS[log.level] || ""
                  }`}
                >
                  <td className="py-1.5 px-2 text-[var(--text-tertiary)] whitespace-nowrap">
                    {new Date(log.created_at).toLocaleString("es-AR")}
                  </td>
                  <td className="py-1.5 px-2 font-medium">
                    <span
                      className={`text-xs px-1.5 py-0.5 rounded ${
                        log.level === "CRITICAL"
                          ? "bg-[var(--gnome-red-3)] text-white"
                          : log.level === "ERROR"
                            ? "text-[var(--gnome-red-3)]"
                            : log.level === "WARNING"
                              ? "text-[var(--gnome-orange-3)]"
                              : "text-[var(--gnome-blue-3)]"
                      }`}
                    >
                      {log.level}
                    </span>
                  </td>
                  <td className="py-1.5 px-2 font-mono">{log.module}</td>
                  <td className="py-1.5 px-2 max-w-lg truncate" title={log.message}>
                    {log.message}
                  </td>
                </tr>
              ))}
              {logs.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-4 text-center text-[var(--text-tertiary)]">
                    Sin logs de plataforma
                  </td>
                </tr>
              )}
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
  );
}
