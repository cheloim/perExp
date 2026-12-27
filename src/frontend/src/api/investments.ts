import { api } from "./http";
import type { Investment, InvestmentCreate } from "../types";

// Investments
export const getInvestments = (broker?: string) =>
  api.get<Investment[]>("/investments", { params: broker ? { broker } : {} }).then((r) => r.data);

export const createInvestment = (data: InvestmentCreate) =>
  api.post<Investment>("/investments", data).then((r) => r.data);

export const updateInvestment = (id: number, data: InvestmentCreate) =>
  api.put<Investment>(`/investments/${id}`, data).then((r) => r.data);

export const updateInvestmentPrice = (id: number, current_price: number | null) =>
  api.patch<Investment>(`/investments/${id}/price`, { current_price }).then((r) => r.data);

export const getInvestmentHistory = (id: number, range: "1d" | "7d" | "30d" = "7d") =>
  api
    .get<{
      ticker: string;
      currency: string;
      current_price: number | null;
      history: { date: string; close: number }[];
    }>(`/investments/${id}/history`, { params: { range } })
    .then((r) => r.data);

export const lookupSymbol = (symbol: string) =>
  api
    .get<{
      symbol: string;
      name: string;
      price: number | null;
      currency: string;
    } | null>("/investments/lookup", { params: { symbol } })
    .then((r) => r.data);

export const fetchUsdRate = () =>
  lookupSymbol("USDARS=X").then((data) => {
    if (!data || !data.price) return null;
    return {
      rate: data.price,
      date: new Date().toISOString().split("T")[0],
      source: "Yahoo",
    };
  });

export const lookupSymbols = (symbols: string[]) =>
  api
    .get<Record<string, { symbol: string; name: string; price: number | null; currency: string }>>(
      "/investments/lookup-batch",
      { params: { symbols: symbols.join(",") } },
    )
    .then((r) => r.data);

export const deleteInvestment = (id: number) =>
  api.delete(`/investments/${id}`).then((r) => r.data);
export const syncIOL = () =>
  api
    .post<{
      broker: string;
      created: number;
      updated: number;
      removed: number;
      total: number;
    }>("/investments/sync/iol")
    .then((r) => r.data);

export const syncPPI = () =>
  api
    .post<{
      broker: string;
      created: number;
      updated: number;
      removed: number;
    }>("/investments/sync/ppi")
    .then((r) => r.data);

export const getUsdRate = () =>
  api
    .get<{
      rate: number;
      date: string;
      source: string;
      warning?: string;
    }>("/fx/usd-rate", { params: { purpose: "display" } })
    .then((r) => r.data);

export const refreshManualPrices = () =>
  api.post<{ updated: number }>("/investments/refresh-manual-prices").then((r) => r.data);

export const getManualCashBalances = () =>
  api
    .get<Record<string, { ars: number | null; usd: number | null }>>(
      "/investments/manual-cash-balances",
    )
    .then((r) => r.data);

export const putManualCashBalance = (broker: string, ars: number | null, usd: number | null) =>
  api
    .put(`/investments/manual-cash-balances/${encodeURIComponent(broker)}`, {
      ars,
      usd,
    })
    .then((r) => r.data);

export const deleteManualCashBalance = (broker: string) =>
  api.delete(`/investments/manual-cash-balances/${encodeURIComponent(broker)}`).then((r) => r.data);

export const getCashBalances = () =>
  api
    .get<{
      iol: {
        ars: number | null;
        usd: number | null;
        configured: boolean;
        error?: string;
      };
      ppi: {
        ars: number | null;
        usd: number | null;
        configured: boolean;
        error?: string;
        _raw_keys?: string[];
      };
    }>("/investments/cash-balances")
    .then((r) => r.data);
