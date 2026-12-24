import { api } from "./http";
import type { Category, CategorySuggestion, Tag } from "../types";

// Categories
export const getCategories = () => api.get<Category[]>("/categories").then((r) => r.data);

export const createCategory = (data: Omit<Category, "id">) =>
  api.post<Category>("/categories", data).then((r) => r.data);

export const updateCategory = (id: number, data: Omit<Category, "id">) =>
  api.put<Category>(`/categories/${id}`, data).then((r) => r.data);

export const deleteCategory = (id: number) => api.delete(`/categories/${id}`).then((r) => r.data);

export const suggestCategory = (data: { description: string; amount?: number }) =>
  api.post<CategorySuggestion | null>("/categories/suggest", data).then((r) => r.data);

export const getTags = (): Promise<Tag[]> => api.get("/tags").then((r) => r.data);

export const createTag = (payload: {
  name: string;
  color?: string;
  card_id?: number;
  account_id?: number;
  group_name?: string;
}): Promise<Tag> => api.post("/tags", payload).then((r) => r.data);

export const deleteTag = (id: number): Promise<void> =>
  api.delete(`/tags/${id}`).then((r) => r.data);

export const updateTag = (
  id: number,
  payload: {
    name?: string;
    color?: string;
    group_name?: string;
    card_id?: number | null;
    account_id?: number | null;
  },
): Promise<Tag> => api.put(`/tags/${id}`, payload).then((r) => r.data);

export const bulkUpdateTags = (payload: {
  ids: number[];
  tag_ids: number[];
  mode?: string;
}): Promise<{ updated: number }> => api.post("/expenses/bulk-tags", payload).then((r) => r.data);

// Suggestions (AI auto-categorization)
export interface SuggestionItem {
  id: number;
  expense_id: number;
  description: string;
  amount: number;
  date: string;
  suggested_category_id: number;
  category_name: string;
  parent_name?: string | null;
  confidence: number;
  status: string;
  source: string;
}

export const getSuggestions = (status: string = "pending") =>
  api.get<SuggestionItem[]>("/suggestions", { params: { status } }).then((r) => r.data);

export const approveSuggestion = (id: number) =>
  api.post(`/suggestions/${id}/approve`).then((r) => r.data);

export const rejectSuggestion = (id: number) =>
  api.post(`/suggestions/${id}/reject`).then((r) => r.data);

export const approveAllSuggestions = (minConfidence: number = 0.7) =>
  api
    .post("/suggestions/approve-all", null, { params: { min_confidence: minConfidence } })
    .then((r) => r.data);

export const discardAllSuggestions = () => api.post("/suggestions/discard-all").then((r) => r.data);
