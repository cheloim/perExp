import { useRef } from "react";
import { createImportJob } from "../api/client";
import { sidebarIcons } from "./SidebarIcons";
import { useUploadProgress } from "../context/UploadProgressContext";
import { showToast } from "../utils/toast";

export default function ImportUploadButton({
  variant = "sidebar",
}: {
  /** `sidebar` keeps the hover-reveal label; `menu` is a normal menu row. */
  variant?: "sidebar" | "menu";
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { addUpload, updateUpload } = useUploadProgress();

  const handleClick = () => {
    inputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    // Procesar archivos uno por uno
    for (const file of Array.from(files)) {
      const uploadId = addUpload(file.name);
      const abortController = new AbortController();

      // Store abort controller in upload state
      updateUpload(uploadId, { abortController });

      try {
        // Pass abort signal and upload progress callback to createImportJob
        const job = await createImportJob(file, abortController.signal, (progress) => {
          updateUpload(uploadId, { progress });
        });
        // Set status based on backend response (QUEUED or PROCESSING)
        const initialStatus = job.status === "QUEUED" ? "queued" : "processing";
        updateUpload(uploadId, {
          status: initialStatus,
          jobId: job.id,
          progress: undefined,
          startedAt: Date.now(),
        });
        // Show toast notification in top-right
        showToast(`Procesando ${file.name}...`, "info", 5000, "bottom-center");
      } catch (error: unknown) {
        const err = error as { name?: string; message?: string };
        // Handle abort error
        if (err.name === "AbortError" || err.name === "CanceledError") {
          updateUpload(uploadId, { status: "failed", error: "Cancelado" });
        } else {
          // Marcar como fallido
          updateUpload(uploadId, {
            status: "failed",
            error: err.message ?? "Error",
          });
          showToast(`Error: ${err.message ?? "Unknown"}`, "error", 5000, "bottom-center");
        }
      }
    }

    // Limpiar input
    e.target.value = "";
  };

  return (
    <>
      <button
        onClick={handleClick}
        title="Importar archivos"
        aria-label="Importar archivos"
        role={variant === "menu" ? "menuitem" : undefined}
        data-tour={variant === "sidebar" ? "sidebar-import" : undefined}
        className={
          variant === "menu"
            ? "flex min-h-11 w-full items-center gap-3 px-4 py-2 text-left text-sm text-[var(--text-primary)] transition-colors hover:bg-[var(--color-base-alt)]"
            : "group/import flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-sm font-medium text-[var(--color-sidebar-icon)] transition-all duration-150 hover:bg-[var(--color-base-alt)] hover:text-[var(--text-primary)]"
        }
      >
        <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center">
          {sidebarIcons.import}
        </span>
        <span
          className={
            variant === "menu"
              ? "whitespace-nowrap"
              : "w-0 overflow-hidden whitespace-nowrap opacity-0 transition-all duration-300 group-hover:w-auto group-hover:opacity-100"
          }
        >
          Importar
        </span>
      </button>

      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".pdf,.csv,.xlsx,.xls"
        onChange={handleFileChange}
        className="hidden"
      />
    </>
  );
}
