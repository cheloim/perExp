import { api } from "./http";
import type { ExpenseImageResponse, TranscriptionResponse } from "../types";

export const transcribeAudio = (
  file: Blob,
  durationSeconds: number,
  signal?: AbortSignal,
): Promise<TranscriptionResponse> => {
  const form = new FormData();
  form.append("file", file, "voice-input");
  form.append("duration_seconds", String(durationSeconds));
  return api
    .post<TranscriptionResponse>("/capture/transcribe", form, { signal })
    .then((response) => response.data);
};

export const extractExpenseFromImage = (
  file: File,
  hint?: string,
  signal?: AbortSignal,
): Promise<ExpenseImageResponse> => {
  const form = new FormData();
  form.append("file", file);
  if (hint) form.append("hint", hint);
  return api
    .post<ExpenseImageResponse>("/capture/expense-image", form, { signal })
    .then((response) => response.data);
};
