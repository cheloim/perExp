import type { TagSummary } from "../../types";
import type {
  getCreditCardPasivos,
  getInstallmentsMonthlyLoad,
  getScheduledSummary,
} from "../../api/client";

export type MonthlyLoadEntry = Awaited<ReturnType<typeof getInstallmentsMonthlyLoad>>[number];

export type ScheduledSummaryData = Awaited<ReturnType<typeof getScheduledSummary>>;

export type PasivosData = Awaited<ReturnType<typeof getCreditCardPasivos>>;

export type QuickEditType = "category" | "cuenta";

export interface DashboardCategory {
  category_name: string;
  category_color: string;
  total: number;
  previous_total?: number;
  category_id?: number | null;
}

export interface DashboardPieDatum {
  name: string;
  color: string;
  total: number;
}

export interface EvolutionPoint {
  month: string;
  total: number;
  count: number;
}

export interface PaymentMethodTag extends TagSummary {
  current_amount: number;
}

export interface PaymentMethodsData {
  displayed: PaymentMethodTag[];
  total: number;
}
