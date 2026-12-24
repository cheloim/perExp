import { api } from "./http";
import type { CardsMapping, ImportJob, SmartImportRow } from "../types";

// Import Jobs
export async function createImportJob(
  file: File,
  signal?: AbortSignal,
  onUploadProgress?: (progress: number) => void,
): Promise<ImportJob> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await api.post("/import-jobs", formData, {
    headers: { "Content-Type": "multipart/form-data" },
    signal, // Pass abort signal to axios
    onUploadProgress: (progressEvent) => {
      if (onUploadProgress && progressEvent.total) {
        const progress = Math.round((progressEvent.loaded * 100) / progressEvent.total);
        onUploadProgress(progress);
      }
    },
  });
  return res.data;
}

export async function listImportJobs(status?: string): Promise<ImportJob[]> {
  const res = await api.get("/import-jobs", { params: { status } });
  return res.data;
}

export async function getImportJob(jobId: number): Promise<ImportJob> {
  const res = await api.get(`/import-jobs/${jobId}`);
  return res.data;
}

export async function confirmImportJob(
  jobId: number,
  rows: SmartImportRow[],
  cardsMapping?: CardsMapping,
): Promise<{ imported: number; skipped: number; scheduled: number }> {
  const res = await api.post(`/import-jobs/${jobId}/confirm`, {
    rows,
    cards_mapping: cardsMapping,
  });
  return res.data;
}

export async function deleteImportJob(jobId: number): Promise<void> {
  await api.delete(`/import-jobs/${jobId}`);
}
