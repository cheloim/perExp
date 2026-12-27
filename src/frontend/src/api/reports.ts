import { api, getStoredToken } from "./http";
import type { MonthlyReportData } from "../types/reports";

export const getMonthlyReport = (params?: { month?: string }) =>
  api
    .get<{
      month: string;
      total_expenses: number;
      total_income: number;
      savings_rate: number;
      expense_count: number;
      top_categories: {
        total: number;
        count: number;
        name: string;
        color: string;
      }[];
      previous_total: number;
      previous_income: number;
      mom_change: number;
      is_current_month?: boolean;
      mtd_cutoff_day?: number | null;
      previous_mtd_total?: number;
      previous_mtd_income?: number;
      mtd_change?: number;
      projected_total?: number | null;
      trend_history: { month: string; expenses: number; income: number }[];
      analysis: {
        summary: string;
        highlights: string[];
        concern: string | null;
        tip: string;
      } | null;
    }>("/dashboard/monthly-report", { params })
    .then((r) => r.data);

export const getMonthlyReports = () =>
  api
    .get<{
      reports: {
        month: string;
        status: "ready" | "pending" | "failed" | "READY" | "PENDING" | "FAILED";
        total_expenses: number | null;
        generated_at: string | null;
        error_message?: string | null;
      }[];
    }>("/dashboard/monthly-reports")
    .then((r) => r.data);

export const generateMonthlyReport = (month: string) =>
  api
    .post<{
      month: string;
      status: string;
    }>(`/dashboard/monthly-reports/generate?month=${month}`)
    .then((r) => r.data);

export const getMonthlyReportDetail = (month: string) =>
  api.get<MonthlyReportData>(`/dashboard/monthly-reports/${month}`).then((r) => r.data);

export const fetchMonthlyReportHtml = async (month: string): Promise<Blob> => {
  const token = getStoredToken();
  const res = await fetch(`/api/dashboard/monthly-reports/${month}/export`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error("Failed to export report");
  return res.blob();
};

export const downloadMonthlyReportHtml = async (month: string) => {
  const blob = await fetchMonthlyReportHtml(month);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `reporte-${month}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};
