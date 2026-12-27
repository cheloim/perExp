import { api } from "./http";
import type { AITrendsResponse, DashboardSummary, TagSummary, TopMerchant } from "../types";

// Dashboard
export const getDashboard = (params?: {
  month?: string;
  group_by?: "week" | "month" | "year";
  search?: string;
  person?: string;
  category_id?: number;
  bank?: string;
}) => api.get<DashboardSummary>("/dashboard/summary", { params }).then((r) => r.data);
export const getScheduledSummary = () =>
  api
    .get<{
      installments: {
        id: number;
        description: string;
        amount: number;
        currency: string;
        scheduled_date: string;
        installment_number: number;
        installment_total: number;
        category_name: string | null;
        category_color: string | null;
        card: string;
        bank: string;
      }[];
      manual: {
        id: number;
        description: string;
        amount: number;
        currency: string;
        scheduled_date: string;
        category_name: string | null;
        category_color: string | null;
        card: string;
        bank: string;
      }[];
    }>("/dashboard/scheduled-summary")
    .then((r) => r.data);

export const getCreditCardPasivos = () =>
  api
    .get<{
      total_pasivos: number;
      count: number;
      pasivos: {
        id: number;
        description: string;
        amount: number;
        currency: string;
        scheduled_date: string;
        installment_number: number;
        installment_total: number;
        card: string;
        bank: string;
      }[];
    }>("/dashboard/credit-card-pasivos")
    .then((r) => r.data);
export async function getTagSummary(groups?: string): Promise<TagSummary[]> {
  const { data } = await api.get("/dashboard/tag-summary", {
    params: groups ? { groups } : undefined,
  });
  return data;
}
export const getDashboardAITrends = (params?: { month?: string }) =>
  api.get<AITrendsResponse>("/dashboard/ai-trends", { params }).then((r) => r.data);

export const getCategoryTrend = (months = 4, anchorMonth?: string, person?: string) =>
  api
    .get<{
      rows: Record<string, number | string>[];
      categories: { name: string; color: string }[];
    }>("/dashboard/category-trend", {
      params: { months, anchor_month: anchorMonth, person },
    })
    .then((r) => r.data);
export const getTopMerchants = (params?: {
  month?: string;
  person?: string;
  bank?: string;
  limit?: number;
}) => api.get<TopMerchant[]>("/dashboard/top-merchants", { params }).then((r) => r.data);
