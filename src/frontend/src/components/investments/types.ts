import type { Investment } from "../../types";

export type SortField =
  "name" | "type" | "broker" | "cost_basis" | "current_value" | "pnl" | "pnl_pct";

export interface SortState {
  field: SortField;
  dir: "asc" | "desc";
}

export type AggregatedInvestment = Investment & {
  brokers: string[];
  investments: Investment[];
};

export interface BrokerAggregate {
  broker: string;
  arsValue: number;
  usdValue: number;
  arsPnl: number;
  usdPnl: number;
  count: number;
}

export interface UsdRate {
  rate: number;
  date: string;
}

export interface SyncMessage {
  text: string;
  ok: boolean;
}

export interface CashBalances {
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
}
