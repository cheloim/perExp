import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  getInvestments,
  createInvestment,
  updateInvestment,
  deleteInvestment,
  getSettings,
  syncIOL,
  syncPPI,
  refreshManualPrices,
  getUsdRate,
  getCashBalances,
  getManualCashBalances,
  putSetting,
  deleteBrokerSettings,
  lookupSymbol,
  lookupSymbols,
} from "../api/client";
import type { Investment, InvestmentCreate } from "../types";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { formatMoney } from "../utils/format";
import { InvestmentDetailModal } from "../components/InvestmentDetailModal";

// Parses "1.234,56" or "1234,56" or "1234.56" → 1234.56
import { CurrencyInput } from "../components/ui/CurrencyInput";
import Dialog from "../components/ui/Dialog";
import ChartCard from "../components/ui/ChartCard";
import FilterChip from "../components/ui/FilterChip";
import Money from "../components/ui/Money";
import PageHeader from "../components/ui/PageHeader";
import PageState from "../components/ui/PageState";
import { QueryErrorBanner } from "../components/ui/QueryState";
import { SkeletonCard } from "../components/ui/Skeleton";
import SummaryBar from "../components/ui/SummaryBar";

const INVESTMENT_TYPES = [
  "Acción",
  "Cedear",
  "Bono",
  "Letra",
  "ON",
  "FCI",
  "Caución",
  "Plazo Fijo",
  "Otro",
];

const BROKERS = ["InvertirOnline", "Portfolio Personal"];

const DEFAULT_TYPE_COLOR = "var(--gnome-gray-2)";

/**
 * Chart palette from the app tokens. These are the same hues used by the
 * phase 2 mocks; labels stay in the regular accessible text token.
 */
const TYPE_COLORS: Record<string, string> = {
  Acción: "var(--gnome-blue-4)",
  Cedear: "var(--gnome-purple-2)",
  Bono: "var(--gnome-blue-3)",
  Letra: "var(--gnome-green-4)",
  ON: "var(--gnome-green-5)",
  FCI: "var(--gnome-orange-2)",
  Caución: "var(--gnome-yellow-6)",
  "Plazo Fijo": "var(--gnome-orange-4)",
  Otro: "var(--gnome-gray-2)",
};

const BROKER_COLORS = [
  "var(--gnome-blue-4)",
  "var(--gnome-gray-2)",
  "var(--gnome-purple-2)",
  "var(--gnome-green-4)",
  "var(--gnome-orange-2)",
];

function typeColor(type?: string | null) {
  return TYPE_COLORS[type ?? ""] ?? DEFAULT_TYPE_COLOR;
}

function fmtPct(pct: number) {
  return `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`;
}

function PnlChip({
  pnl,
  pnl_pct,
  currency,
  showInUsd,
  usdRate,
  compact = false,
}: {
  pnl: number | null;
  pnl_pct: number | null;
  currency: string;
  showInUsd?: boolean;
  usdRate?: { rate: number; date: string };
  compact?: boolean;
}) {
  if (pnl === null) return <span className="text-tertiary text-xs">—</span>;
  const pos = pnl >= 0;
  const displayPnl = showInUsd && usdRate && currency === "ARS" ? pnl / usdRate.rate : pnl;
  const displayCurrency = showInUsd && usdRate && currency === "ARS" ? "USD" : currency;
  return (
    <div className={compact ? "flex items-center gap-1.5" : "flex flex-col items-end gap-0.5"}>
      <span
        className={`inline-flex items-center gap-0.5 font-semibold ${
          compact ? "text-xs" : "text-sm"
        } ${pos ? "text-[var(--color-success-text)]" : "text-[var(--color-danger-text)]"}`}
      >
        {pos ? "+" : ""}
        <Money amount={displayPnl} currency={displayCurrency} size={compact ? "sm" : "md"} />
      </span>
      {pnl_pct !== null && (
        <span
          className={`${pos ? "text-[var(--color-success-text)]" : "text-[var(--color-danger-text)]"} ${
            compact ? "text-[11px] font-normal opacity-80" : "text-xs"
          }`}
        >
          {fmtPct(pnl_pct)}
        </span>
      )}
    </div>
  );
}

function InvestmentModal({
  initial,
  onClose,
  onSave,
  defaultBroker,
  knownBrokers = [],
}: {
  initial?: Investment | null;
  onClose: () => void;
  onSave: (data: InvestmentCreate) => void;
  defaultBroker?: string | null;
  knownBrokers?: string[];
}) {
  const allBrokers = [...new Set([...BROKERS, ...knownBrokers])];
  const emptyForm: InvestmentCreate = {
    ticker: "",
    name: "",
    type: "Acción",
    broker: defaultBroker || "InvertirOnline",
    quantity: 0,
    avg_cost: 0,
    current_price: null,
    currency: "ARS",
    notes: "",
  };
  const [form, setForm] = useState<InvestmentCreate>(
    initial
      ? {
          ticker: initial.ticker,
          name: initial.name,
          type: initial.type || "Acción",
          broker: initial.broker || "InvertirOnline",
          quantity: initial.quantity,
          avg_cost: initial.avg_cost,
          current_price: initial.current_price,
          currency: initial.currency || "ARS",
          notes: initial.notes,
        }
      : emptyForm,
  );

  const [symbolSearchError, setSymbolSearchError] = useState(false);
  const [isLookingUpSymbol, setIsLookingUpSymbol] = useState(false);

  useEffect(() => {
    const symbol = form.ticker?.trim() || "";
    if (symbol.length < 1) {
      setSymbolSearchError(false);
      return;
    }

    const timer = setTimeout(async () => {
      setIsLookingUpSymbol(true);
      setSymbolSearchError(false);
      try {
        const result = await lookupSymbol(symbol);
        if (result) {
          if (!form.name) set("name", result.name);
          if (result.price) set("current_price", result.price);
        } else {
          setSymbolSearchError(true);
        }
      } catch {
        setSymbolSearchError(true);
      } finally {
        setIsLookingUpSymbol(false);
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [form.ticker]);

  const set = (k: keyof InvestmentCreate, v: unknown) => setForm((prev) => ({ ...prev, [k]: v }));

  const isValid = (form.ticker?.trim().length ?? 0) > 0 && (form.quantity ?? 0) > 0;

  return (
    <Dialog
      isOpen
      onClose={onClose}
      title={initial ? "Editar inversión" : "Nueva inversión"}
      size="lg"
      footer={
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="gnome-btn-secondary flex-1">
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => onSave(form)}
            disabled={!isValid}
            className="gnome-btn-primary flex-1 disabled:opacity-60"
          >
            Guardar
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Broker + Type */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-secondary mb-1">Broker</label>
            <select
              value={allBrokers.includes(form.broker ?? "") ? form.broker : "__custom__"}
              onChange={(e) => set("broker", e.target.value === "__custom__" ? "" : e.target.value)}
              className="w-full input"
            >
              {allBrokers.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
              <option value="__custom__">Otro…</option>
            </select>
            {!allBrokers.includes(form.broker ?? "") && (
              <input
                type="text"
                value={form.broker}
                onChange={(e) => set("broker", e.target.value)}
                placeholder="Nombre del broker"
                className="w-full input mt-1.5"
                autoFocus
              />
            )}
          </div>
          <div>
            <label className="block text-sm font-medium text-secondary mb-1">Tipo</label>
            <select
              value={form.type}
              onChange={(e) => set("type", e.target.value)}
              className="w-full input"
            >
              {INVESTMENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Symbol + Name */}
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-sm font-medium text-secondary mb-1">Symbol</label>
            <div className="relative">
              <input
                type="text"
                value={form.ticker}
                onChange={(e) => set("ticker", e.target.value.toUpperCase())}
                placeholder="GGAL"
                className="w-full input uppercase pr-8"
              />
              {isLookingUpSymbol && (
                <span className="absolute right-3 top-1/2 -translate-y-1/2">
                  <span className="spinner" />
                </span>
              )}
            </div>
          </div>
          <div className="col-span-2">
            <label className="block text-sm font-medium text-secondary mb-1">Nombre</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => set("name", e.target.value)}
              placeholder="Grupo Financiero Galicia"
              className="w-full input"
            />
          </div>
        </div>

        {/* Quantity + Currency */}
        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2">
            <label className="block text-sm font-medium text-secondary mb-1">Cantidad</label>
            <input
              type="number"
              value={form.quantity}
              onChange={(e) => set("quantity", parseFloat(e.target.value) || 0)}
              onFocus={(e) => e.target.select()}
              className="w-full input"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-secondary mb-1">Moneda</label>
            <select
              value={form.currency}
              onChange={(e) => set("currency", e.target.value)}
              className="w-full input"
            >
              <option value="ARS">ARS</option>
              <option value="USD">USD</option>
            </select>
          </div>
        </div>

        {/* Avg cost + Current price */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-secondary mb-1">Precio promedio</label>
            <CurrencyInput
              value={form.avg_cost ?? null}
              onChange={(v) => set("avg_cost", v ?? 0)}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-secondary mb-1">Precio actual</label>
            <CurrencyInput
              value={form.current_price ?? null}
              onChange={(v) => set("current_price", v)}
              placeholder="Opcional"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-secondary mb-1">Notas</label>
          <textarea
            value={form.notes}
            onChange={(e) => set("notes", e.target.value)}
            className="w-full input"
            rows={2}
          />
        </div>

        {symbolSearchError && (
          <p className="text-xs text-warning">
            ⚠️ No se encontró el symbol. No se podrá actualizar el precio automáticamente.
          </p>
        )}
      </div>
    </Dialog>
  );
}

function CredentialsModal({
  settings,
  onClose,
  onSaved,
}: {
  settings: Record<string, string | boolean>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const iolOk = settings.iol_configured === "true" || settings.iol_configured === true;
  const ppiOk = settings.ppi_configured === "true" || settings.ppi_configured === true;

  const [iolUser, setIolUser] = useState("");
  const [iolPass, setIolPass] = useState("");
  const [ppiKey, setPpiKey] = useState("");
  const [ppiSec, setPpiSec] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const pairs: [string, string][] = [];
      if (iolUser) pairs.push(["iol_username", iolUser]);
      if (iolPass) pairs.push(["iol_password", iolPass]);
      if (ppiKey) pairs.push(["ppi_api_key", ppiKey]);
      if (ppiSec) pairs.push(["ppi_api_secret", ppiSec]);
      await Promise.all(pairs.map(([k, v]) => putSetting(k, v)));
      setSaved(true);
      setIolUser("");
      setIolPass("");
      setPpiKey("");
      setPpiSec("");
      onSaved();
    } catch (err: any) {
      setError(err?.response?.data?.detail ?? "Error al guardar credenciales");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBroker = async (broker: string) => {
    setSaving(true);
    setError(null);
    try {
      await deleteBrokerSettings(broker);
      setConfirmDelete(null);
      setSaved(true);
      onSaved();
    } catch (err: any) {
      setError(err?.response?.data?.detail ?? "Error al borrar configuración");
    } finally {
      setSaving(false);
    }
  };

  const hasChanges = iolUser || iolPass || ppiKey || ppiSec;

  return (
    <Dialog
      isOpen
      onClose={onClose}
      title="Configuración de brokers"
      size="md"
      closeLabel="Cerrar configuración"
      footer={
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="gnome-btn-secondary flex-1">
            Cerrar
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!hasChanges || saving}
            className="gnome-btn-primary flex-1 disabled:opacity-40"
          >
            {saving ? "Guardando..." : "Guardar"}
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        {saved && (
          <div className="bg-success/10 border border-success/30 rounded-lg px-3 py-2 text-xs text-[var(--color-success-text)] font-medium">
            ✓ Credenciales guardadas correctamente
          </div>
        )}
        {error && (
          <div className="bg-danger/10 border border-danger/30 rounded-lg px-3 py-2 text-xs text-[var(--color-danger-text)] font-medium">
            ✗ {error}
          </div>
        )}

        {/* IOL */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-tertiary uppercase tracking-wider">
              InvertirOnline
            </p>
            <div className="flex items-center gap-2">
              <span
                className={`text-xs font-medium ${iolOk ? "text-[var(--color-success-text)]" : "text-tertiary"}`}
              >
                {iolOk ? "✓ configurado" : "✗ sin credenciales"}
              </span>
              {iolOk && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete("iol")}
                  aria-label="Borrar credenciales de InvertirOnline"
                  className="inline-flex min-h-8 items-center rounded border border-[var(--color-danger)]/30 px-2.5 text-xs font-medium text-[var(--color-danger-text)] transition-colors hover:bg-[var(--color-danger)]/10"
                >
                  ✕ Borrar
                </button>
              )}
            </div>
          </div>
          <input
            type="email"
            value={iolUser}
            onChange={(e) => setIolUser(e.target.value)}
            placeholder={iolOk ? "Usuario (dejar vacío para no cambiar)" : "usuario@email.com"}
            className="w-full input text-sm"
            autoComplete="off"
          />
          <input
            type="password"
            value={iolPass}
            onChange={(e) => setIolPass(e.target.value)}
            placeholder={iolOk ? "Contraseña (dejar vacío para no cambiar)" : "Contraseña"}
            className="w-full input text-sm"
            autoComplete="new-password"
          />
        </div>

        {/* PPI */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-tertiary uppercase tracking-wider">
              Portfolio Personal
            </p>
            <div className="flex items-center gap-2">
              <span
                className={`text-xs font-medium ${ppiOk ? "text-[var(--color-success-text)]" : "text-tertiary"}`}
              >
                {ppiOk ? "✓ configurado" : "✗ sin credenciales"}
              </span>
              {ppiOk && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete("ppi")}
                  aria-label="Borrar credenciales de Portfolio Personal"
                  className="inline-flex min-h-8 items-center rounded border border-[var(--color-danger)]/30 px-2.5 text-xs font-medium text-[var(--color-danger-text)] transition-colors hover:bg-[var(--color-danger)]/10"
                >
                  ✕ Borrar
                </button>
              )}
            </div>
          </div>
          <input
            type="password"
            value={ppiKey}
            onChange={(e) => setPpiKey(e.target.value)}
            placeholder={ppiOk ? "API Key (dejar vacío para no cambiar)" : "API Key"}
            className="w-full input text-sm"
            autoComplete="new-password"
          />
          <input
            type="password"
            value={ppiSec}
            onChange={(e) => setPpiSec(e.target.value)}
            placeholder={ppiOk ? "API Secret (dejar vacío para no cambiar)" : "API Secret"}
            className="w-full input text-sm"
            autoComplete="new-password"
          />
        </div>
      </div>

      {/* Delete confirmation dialog */}
      {confirmDelete && (
        <div className="absolute inset-0 bg-black/50 rounded-lg flex items-center justify-center z-10">
          <div className="card p-5 mx-4 max-w-sm space-y-4">
            <p className="text-sm text-[var(--text-primary)] font-medium">
              ¿Borrar configuración de {confirmDelete === "iol" ? "IOL" : "PPI"}?
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              Se eliminarán las credenciales y todos los inversiones de este broker. Esta acción no
              se puede deshacer.
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="gnome-btn-secondary flex-1"
                disabled={saving}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleDeleteBroker(confirmDelete)}
                className="gnome-btn-danger flex-1"
                disabled={saving}
              >
                {saving ? "Borrando..." : "Borrar todo"}
              </button>
            </div>
          </div>
        </div>
      )}
    </Dialog>
  );
}

type SortField = "name" | "type" | "broker" | "cost_basis" | "current_value" | "pnl" | "pnl_pct";

export default function InvestmentsPage() {
  const queryClient = useQueryClient();
  const [brokerFilter, setBrokerFilter] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<string | null>(null);
  const [personFilter, setPersonFilter] = useState<string | null>(null);
  const [editing, setEditing] = useState<Investment | null | undefined>(undefined);
  const [viewing, setViewing] = useState<Investment | null>(null);
  const [viewingAggregated, setViewingAggregated] = useState<
    (Investment & { brokers: string[]; investments: Investment[] }) | null
  >(null);
  const [sort, setSort] = useState<{ field: SortField; dir: "asc" | "desc" }>({
    field: "current_value",
    dir: "desc",
  });
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);
  const [showCreds, setShowCreds] = useState(false);
  const [syncMsg, setSyncMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [showInUsd, setShowInUsd] = useState(false);
  const [usdRate, setUsdRate] = useState<{ rate: number; date: string } | null>(null);
  const [usdLoading, setUsdLoading] = useState(false);
  const lastUsdRateFetchRef = useRef<number>(0);
  const [brokerDropdownOpen, setBrokerDropdownOpen] = useState<string | null>(null);
  const [yahooPrices, setYahooPrices] = useState<
    Record<string, { price: number; currency: string }>
  >({});
  const scrollIntervalRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (scrollIntervalRef.current) clearInterval(scrollIntervalRef.current);
    };
  }, []);

  // ── Filter by broker (defined early for use in useEffect) ───────────────────────
  // brokerFiltered se calcula dentro del useEffect para evitar ReferenceError

  // Close broker dropdown when clicking outside
  useEffect(() => {
    if (!brokerDropdownOpen) return;
    const handleClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest("[data-broker-dropdown]")) {
        setBrokerDropdownOpen(null);
      }
    };
    document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, [brokerDropdownOpen]);

  const { data: settings = {} } = useQuery({
    queryKey: ["settings"],
    queryFn: getSettings,
    staleTime: 60_000,
  });
  const { data: cashBalances } = useQuery({
    queryKey: ["cash-balances"],
    queryFn: getCashBalances,
    staleTime: 15 * 60_000,
  });
  useQuery({
    queryKey: ["manual-cash-balances"],
    queryFn: getManualCashBalances,
    staleTime: 0,
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["investments"] });

  const isBusinessHoursARG = () => {
    const now = new Date();
    const argTime = new Date(
      now.toLocaleString("en-US", {
        timeZone: "America/Argentina/Buenos_Aires",
      }),
    );
    const hours = argTime.getHours();
    return hours >= 8 && hours < 19;
  };

  const fetchUsdRateIfNeeded = useCallback(async () => {
    if (!usdRate || Date.now() - lastUsdRateFetchRef.current > 30 * 60 * 1000) {
      if (isBusinessHoursARG()) {
        try {
          const r = await getUsdRate();
          setUsdRate(r);
          lastUsdRateFetchRef.current = Date.now();
        } catch {
          /* silent fail for auto-fetch */
        }
      }
    }
  }, [usdRate]);

  const handleToggleUsd = async () => {
    if (showInUsd) {
      setShowInUsd(false);
      return;
    }
    setUsdLoading(true);
    try {
      const r = await getUsdRate();
      setUsdRate(r);
      lastUsdRateFetchRef.current = Date.now();
      setShowInUsd(true);
      showSync(`1 USD = ${formatMoney(r.rate, "ARS")} · ${r.date}`, true);
    } catch {
      showSync("No se pudo obtener el tipo de cambio USD", false);
    } finally {
      setUsdLoading(false);
    }
  };

  useEffect(() => {
    if (isBusinessHoursARG()) {
      fetchUsdRateIfNeeded();
    }
    const timer = setInterval(fetchUsdRateIfNeeded, 60 * 1000);
    return () => clearInterval(timer);
  }, [fetchUsdRateIfNeeded]);

  const {
    data: investments = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["investments"],
    queryFn: () => getInvestments(),
  });

  // ── Filter by broker (useMemo to avoid initialization order issues) ────────────
  const brokerFiltered = useMemo(
    () => investments.filter((i) => !brokerFilter || i.broker === brokerFilter),
    [investments, brokerFilter],
  );

  const persons = [
    ...new Set(investments.map((i) => i.user_name).filter(Boolean)),
  ].sort() as string[];

  // Fetch Yahoo prices for tickers with multiple brokers
  useEffect(() => {
    if (!investments || investments.length === 0) return;
    const tickers = [...new Set(brokerFiltered.map((i) => i.ticker).filter(Boolean))] as string[];
    if (tickers.length === 0) return;

    lookupSymbols(tickers).then((prices) => {
      if (prices) {
        const simplified = Object.fromEntries(
          Object.entries(prices)
            .filter(([, v]) => v.price !== null)
            .map(([k, v]) => [k, { price: v.price as number, currency: v.currency }]),
        );
        setYahooPrices((prev) => ({ ...prev, ...simplified }));
      }
    });
  }, [brokerFiltered]);

  const showSync = (text: string, ok: boolean) => {
    setSyncMsg({ text, ok });
    setTimeout(() => setSyncMsg(null), 10_000);
  };

  const syncAllMut = useMutation({
    mutationFn: async () => {
      const iolOk = settings.iol_configured === "true" || settings.iol_configured === true;
      const ppiOk = settings.ppi_configured === "true" || settings.ppi_configured === true;
      const results: string[] = [];
      const errors: string[] = [];
      if (iolOk) {
        try {
          const r = await syncIOL();
          results.push(`IOL: ${r.updated}↑ ${r.created}+${r.removed > 0 ? ` ${r.removed}✗` : ""}`);
        } catch (e: any) {
          errors.push(`IOL: ${e?.response?.data?.detail ?? "error"}`);
        }
      }
      if (ppiOk) {
        try {
          const r = await syncPPI();
          results.push(`PPI: ${r.updated}↑ ${r.created}+${r.removed > 0 ? ` ${r.removed}✗` : ""}`);
        } catch (e: any) {
          errors.push(`PPI: ${e?.response?.data?.detail ?? "error"}`);
        }
      }
      try {
        const r = await refreshManualPrices();
        if (r.updated > 0) results.push(`Manuales: ${r.updated}↑`);
      } catch {
        /* non-critical */
      }
      if (errors.length) throw new Error(errors.join(" · "));
      return results.join(" · ");
    },
    onSuccess: (msg) => {
      invalidate();
      showSync(msg || "Sincronizado", true);
    },
    onError: (e: Error) => {
      invalidate();
      showSync(e.message, false);
    },
  });

  const syncBrokerMut = useMutation({
    mutationFn: async (broker: string) => {
      if (broker === "InvertirOnline") {
        const r = await syncIOL();
        return `IOL: ${r.updated}↑ ${r.created}+${r.removed > 0 ? ` ${r.removed}✗` : ""}`;
      } else if (broker === "Portfolio Personal") {
        const r = await syncPPI();
        return `PPI: ${r.updated}↑ ${r.created}+${r.removed > 0 ? ` ${r.removed}✗` : ""}`;
      }
      throw new Error(`Sync no disponible para ${broker}`);
    },
    onSuccess: (msg) => {
      invalidate();
      showSync(msg, true);
    },
    onError: (e: Error) => {
      invalidate();
      showSync(e.message, false);
    },
  });

  const createMut = useMutation({
    mutationFn: createInvestment,
    onSuccess: () => {
      invalidate();
      setEditing(undefined);
    },
    onError: () => alert("Error al crear la inversión"),
  });
  const updateMut = useMutation({
    mutationFn: ({ id, data }: { id: number; data: InvestmentCreate }) =>
      updateInvestment(id, data),
    onSuccess: () => {
      invalidate();
      setEditing(undefined);
    },
    onError: () => alert("Error al actualizar la inversión"),
  });
  const deleteMut = useMutation({
    mutationFn: deleteInvestment,
    onSuccess: () => {
      invalidate();
      setDeleteConfirmId(null);
    },
    onError: () => alert("Error al eliminar la inversión"),
  });

  const handleSave = (data: InvestmentCreate) => {
    if (editing && editing.id) updateMut.mutate({ id: editing.id, data });
    else createMut.mutate(data);
  };

  // ── Aggregate by ticker ───────────────────────────────────────────────────────
  type AggregatedInv = Investment & {
    brokers: string[];
    investments: Investment[];
  };

  const { sorted } = useMemo(() => {
    const tickerMap = new Map<string, AggregatedInv>();

    for (const inv of brokerFiltered) {
      const key = inv.ticker || inv.name || `__${inv.id}__`;
      const existing = tickerMap.get(key);
      if (existing) {
        const newQty = existing.quantity + inv.quantity;
        const newAvgCost =
          newQty > 0
            ? ((existing.avg_cost ?? 0) * existing.quantity + (inv.avg_cost ?? 0) * inv.quantity) /
              newQty
            : existing.avg_cost;
        const newCostBasis = (existing.cost_basis ?? 0) + (inv.cost_basis ?? 0);
        const currVal = inv.current_value ?? inv.cost_basis ?? 0;
        const existVal = existing.current_value ?? existing.cost_basis ?? 0;
        const newValue = existVal + currVal;
        const newPnl = newValue - newCostBasis;
        const newPnlPct = newCostBasis ? (newPnl / newCostBasis) * 100 : 0;
        const newPrice =
          inv.current_price &&
          (!existing.current_price ||
            (inv.updated_at && existing.updated_at && inv.updated_at > existing.updated_at))
            ? inv.current_price
            : existing.current_price;
        const newBrokers = existing.brokers.includes(inv.broker)
          ? existing.brokers
          : [...existing.brokers, inv.broker];

        tickerMap.set(key, {
          ...existing,
          quantity: newQty,
          avg_cost: newAvgCost,
          cost_basis: newCostBasis,
          current_value: newValue,
          pnl: newPnl,
          pnl_pct: newPnlPct,
          current_price: newPrice,
          brokers: newBrokers,
          investments: [...existing.investments, inv],
        });
      } else {
        tickerMap.set(key, {
          ...inv,
          brokers: [inv.broker],
          investments: [inv],
        });
      }
    }

    const agg = Array.from(tickerMap.values());

    const vis = agg
      .filter((i) => !typeFilter || (i.type || "Otro") === typeFilter)
      .filter((i) => !personFilter || i.user_name === personFilter)
      .map((inv) => {
        if (inv.ticker && yahooPrices[inv.ticker]?.price) {
          const yf = yahooPrices[inv.ticker];
          const newCurrentValue = inv.quantity * yf.price;
          const newPnl = newCurrentValue - inv.cost_basis;
          const newPnlPct = inv.cost_basis ? (newPnl / inv.cost_basis) * 100 : 0;
          return {
            ...inv,
            current_price: yf.price,
            current_value: newCurrentValue,
            pnl: newPnl,
            pnl_pct: newPnlPct,
          };
        }
        return inv;
      });

    const srt = [...vis].sort((a, b) => {
      const av = a[sort.field as keyof Investment] ?? 0;
      const bv = b[sort.field as keyof Investment] ?? 0;
      if (typeof av === "string")
        return sort.dir === "asc"
          ? av.localeCompare(bv as string)
          : (bv as string).localeCompare(av);
      return sort.dir === "asc" ? (av as number) - (bv as number) : (bv as number) - (av as number);
    });

    return { aggregated: agg, visible: vis, sorted: srt };
  }, [brokerFiltered, typeFilter, personFilter, yahooPrices, sort]);

  const toggleSort = (field: SortField) =>
    setSort((prev) =>
      prev.field === field
        ? { field, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { field, dir: "desc" },
    );

  const sortAria = (field: SortField): "ascending" | "descending" | "none" =>
    sort.field === field ? (sort.dir === "asc" ? "ascending" : "descending") : "none";

  // ── USD conversion helper ────────────────────────────────────────────────────
  const toDisplay = useCallback(
    (amount: number, currency: string) => {
      if (!showInUsd || !usdRate || currency === "USD") return formatMoney(amount, currency);
      return formatMoney(amount / usdRate.rate, "USD");
    },
    [showInUsd, usdRate],
  );

  const toDisplayMoney = useCallback(
    (amount: number, currency: string) => {
      if (!showInUsd || !usdRate || currency === "USD") {
        return <Money amount={amount} currency={currency} />;
      }
      return <Money amount={amount / usdRate.rate} currency="USD" />;
    },
    [showInUsd, usdRate],
  );

  // ── Aggregates ──────────────────────────────────────────────────────────────
  // ── Full portfolio aggregates (unfiltered) for TOTAL ─────────────────────────
  const allArsHoldings = investments.filter((i) => i.currency === "ARS");
  const allUsdHoldings = investments.filter((i) => i.currency === "USD");
  const totalArsValue = allArsHoldings.reduce((s, i) => s + (i.current_value ?? i.cost_basis), 0);
  const totalUsdValue = allUsdHoldings.reduce((s, i) => s + (i.current_value ?? i.cost_basis), 0);
  const totalArsCost = allArsHoldings.reduce((s, i) => s + i.cost_basis, 0);
  const totalUsdCost = allUsdHoldings.reduce((s, i) => s + i.cost_basis, 0);
  const totalArsPnl = totalArsValue - totalArsCost;
  const totalUsdPnl = totalUsdValue - totalUsdCost;
  const usdRateValue = usdRate?.rate ?? 0;

  // Allocation by type — uses broker-filtered only, ignores typeFilter so the chart stays stable
  const visibleForChart = investments.filter((i) => !brokerFilter || i.broker === brokerFilter);
  const byType: Record<string, number> = {};
  for (const inv of visibleForChart) {
    const v = (inv.current_value ?? inv.cost_basis) * (inv.currency === "USD" ? usdRateValue : 1);
    byType[inv.type || "Otro"] = (byType[inv.type || "Otro"] ?? 0) + v;
  }
  const totalValue = Object.values(byType).reduce((s, v) => s + v, 0);
  const byTypeEntries = Object.entries(byType).sort((a, b) => b[1] - a[1]);

  const brokers = [...new Set(investments.map((i) => i.broker).filter(Boolean))];

  // ── Per-broker aggregates ────────────────────────────────────────────────────
  const allBrokers = [
    "InvertirOnline",
    "Portfolio Personal",
    ...brokers.filter((b) => b !== "InvertirOnline" && b !== "Portfolio Personal"),
  ];
  const brokerData = allBrokers
    .map((broker) => {
      const bInv = investments.filter((i) => i.broker === broker);
      const bArs = bInv.filter((i) => i.currency === "ARS");
      const bUsd = bInv.filter((i) => i.currency === "USD");
      const bArsValue = bArs.reduce((s, i) => s + (i.current_value ?? i.cost_basis), 0);
      const bUsdValue = bUsd.reduce((s, i) => s + (i.current_value ?? i.cost_basis), 0);
      const bArsCost = bArs.reduce((s, i) => s + i.cost_basis, 0);
      const bUsdCost = bUsd.reduce((s, i) => s + i.cost_basis, 0);
      const bArsPnl = bArsValue - bArsCost;
      const bUsdPnl = bUsdValue - bUsdCost;
      return {
        broker,
        arsValue: bArsValue,
        usdValue: bUsdValue,
        arsPnl: bArsPnl,
        usdPnl: bUsdPnl,
        count: bInv.length,
      };
    })
    .filter(
      (b) => b.count > 0 || b.broker === "InvertirOnline" || b.broker === "Portfolio Personal",
    );

  // Summary + chart values are derived from the aggregates above; no new data.
  const activeBrokerData = brokerData.filter((b) => b.count > 0);
  const portfolioPositionCount = new Set(
    investments.map((i) => i.ticker || i.name || `__${i.id}__`),
  ).size;
  const arsPositionCount = allArsHoldings.length;
  const usdPositionCount = allUsdHoldings.length;
  const arsPnlPct = totalArsCost ? (totalArsPnl / totalArsCost) * 100 : 0;
  const usdPnlPct = totalUsdCost ? (totalUsdPnl / totalUsdCost) * 100 : 0;
  // Shares use a single valuation currency. The summary itself never adds
  // ARS and USD nominal amounts; it shows both buckets separately.
  const portfolioValueArs = totalArsValue + totalUsdValue * usdRateValue;
  const usdShare = portfolioValueArs
    ? ((totalUsdValue * usdRateValue) / portfolioValueArs) * 100
    : 0;
  const topBroker = activeBrokerData.reduce<(typeof activeBrokerData)[number] | null>(
    (best, broker) => {
      if (!best) return broker;
      return broker.arsValue + broker.usdValue * usdRateValue >
        best.arsValue + best.usdValue * usdRateValue
        ? broker
        : best;
    },
    null,
  );
  const topBrokerShare =
    topBroker && portfolioValueArs
      ? ((topBroker.arsValue + topBroker.usdValue * usdRateValue) / portfolioValueArs) * 100
      : 0;

  const SortIcon = ({ field }: { field: SortField }) => {
    if (sort.field !== field)
      return (
        <span aria-hidden="true" className="ml-1 text-tertiary">
          ↕
        </span>
      );
    return (
      <span aria-hidden="true" className="ml-1 text-[var(--text-primary)]">
        {sort.dir === "asc" ? "↑" : "↓"}
      </span>
    );
  };

  return (
    <div className="flex flex-col min-h-0 h-full">
      {/* Header: stays visible in every query state */}
      <div className="px-6 pt-6">
        <PageHeader
          title="Inversiones"
          subtitle={`Cartera consolidada · ${portfolioPositionCount} posiciones · ${activeBrokerData.length} brokers`}
          badge={
            syncMsg ? (
              <span
                role="status"
                className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                  syncMsg.ok
                    ? "bg-success/20 text-[var(--color-success-text)]"
                    : "bg-danger/20 text-[var(--color-danger-text)]"
                }`}
              >
                {syncMsg.text}
              </span>
            ) : undefined
          }
          actions={
            <>
              {/* ARS / USD display currency */}
              <div
                role="group"
                aria-label="Moneda"
                className="inline-flex items-center rounded-full border border-[var(--border-color)] bg-[var(--color-base-alt)] p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={!showInUsd}
                  onClick={() => setShowInUsd(false)}
                  className={`inline-flex min-h-[2.75rem] items-center rounded-full px-3 text-sm font-medium transition-colors ${
                    !showInUsd
                      ? "bg-[var(--color-primary)] text-[var(--color-on-primary)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  ARS
                </button>
                <button
                  type="button"
                  aria-pressed={showInUsd}
                  onClick={() => {
                    if (!showInUsd) handleToggleUsd();
                  }}
                  disabled={usdLoading}
                  className={`inline-flex min-h-[2.75rem] items-center rounded-full px-3 text-sm font-medium transition-colors disabled:opacity-60 ${
                    showInUsd
                      ? "bg-[var(--color-primary)] text-[var(--color-on-primary)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {usdLoading ? <span className="animate-spin">↻</span> : "USD"}
                </button>
              </div>

              {/* Sync all brokers + manual prices */}
              <button
                onClick={() => syncAllMut.mutate()}
                disabled={
                  syncAllMut.isPending || (!settings.iol_configured && !settings.ppi_configured)
                }
                title={
                  !settings.iol_configured && !settings.ppi_configured
                    ? "Configurá las credenciales primero"
                    : "Sincronizar brokers y actualizar precios"
                }
                className={`gnome-btn-secondary-round text-sm ${
                  syncAllMut.isPending ? "opacity-60" : ""
                }`}
              >
                {syncAllMut.isPending ? <span className="animate-spin inline-block">↻</span> : "↻"}
                <span>Sincronizar</span>
              </button>

              <button
                onClick={() => setShowCreds(true)}
                className="gnome-btn-secondary-round text-sm"
                title="Configurar credenciales"
              >
                <span className="text-base leading-none">⚙</span>
                <span>Config</span>
              </button>

              <button
                onClick={() => setEditing(null)}
                className="gnome-btn-primary-round w-full text-sm md:w-auto"
              >
                <span className="text-base leading-none">+</span>
                <span>Nueva inversión</span>
              </button>
            </>
          }
        />
      </div>

      {isLoading && investments.length === 0 ? (
        <PageState
          state="loading"
          className="px-6 pb-6 pt-6"
          skeleton={
            <div className="space-y-6">
              <SkeletonCard lines={2} />
              <SkeletonCard lines={4} />
            </div>
          }
        />
      ) : isError && investments.length === 0 ? (
        <PageState
          state="error"
          className="px-6 pb-6 pt-6"
          onRetry={refetch}
          errorMessage="No pudimos cargar las inversiones."
        />
      ) : investments.length === 0 ? (
        <PageState
          state="empty"
          className="px-6 pb-6 pt-6"
          emptyTitle="Sin inversiones registradas"
          emptyDescription="Cargá tu primera operación para empezar a seguir tu cartera."
          emptyAction={{
            label: "Agregar tu primera inversión",
            onClick: () => setEditing(null),
          }}
        />
      ) : (
        <PageState state="success" className="space-y-6 px-6 pb-6 pt-6">
          {isError && (
            <QueryErrorBanner
              message="No pudimos actualizar las inversiones. Mostramos los últimos datos disponibles."
              onRetry={refetch}
            />
          )}

          {/* Portfolio summary */}
          <SummaryBar
            ariaLabel="Resumen de la cartera"
            items={[
              {
                label: "Valor ARS",
                value: formatMoney(totalArsValue, "ARS"),
                meta: `${arsPositionCount} ${arsPositionCount === 1 ? "posición" : "posiciones"}`,
              },
              {
                label: "Valor USD",
                value: formatMoney(totalUsdValue, "USD"),
                meta: `${usdPositionCount} ${usdPositionCount === 1 ? "posición" : "posiciones"}`,
              },
              {
                label: "P&L ARS",
                value: `${totalArsPnl >= 0 ? "+" : ""}${formatMoney(totalArsPnl, "ARS")}`,
                meta: `${arsPnlPct >= 0 ? "+" : ""}${arsPnlPct.toFixed(1)}%`,
                tone: totalArsPnl >= 0 ? "success" : "danger",
              },
              {
                label: "P&L USD",
                value: `${totalUsdPnl >= 0 ? "+" : ""}${formatMoney(totalUsdPnl, "USD")}`,
                meta: `${usdPnlPct >= 0 ? "+" : ""}${usdPnlPct.toFixed(1)}%`,
                tone: totalUsdPnl >= 0 ? "success" : "danger",
              },
            ]}
          />

          {/* Broker + person filters */}
          <div className="flex flex-col gap-2">
            <div
              className="flex flex-wrap items-center gap-2"
              role="group"
              aria-label="Filtrar por broker"
            >
              <span className="text-xs font-medium text-[var(--text-secondary)]">Brokers</span>
              <FilterChip
                size="sm"
                selected={brokerFilter === null}
                onClick={() => {
                  setBrokerFilter(null);
                  setBrokerDropdownOpen(null);
                }}
              >
                Todos
              </FilterChip>
              {brokerData.map((b) => {
                const isSelected = brokerFilter === b.broker;
                const isOpen = brokerDropdownOpen === b.broker;
                return (
                  <div key={b.broker} className="relative" data-broker-dropdown>
                    <div
                      className={`flex items-center rounded-full text-sm font-medium transition-all ${
                        isSelected
                          ? "bg-[var(--color-primary)] text-[var(--color-on-primary)]"
                          : "bg-[var(--color-base-alt)] text-[var(--text-secondary)] hover:bg-[var(--color-base)]"
                      }`}
                    >
                      <button
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => setBrokerFilter(isSelected ? null : b.broker)}
                        className="flex min-h-9 items-center gap-1.5 rounded-l-full py-1.5 pl-3 pr-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]"
                      >
                        <span aria-hidden="true">{isSelected ? "●" : "○"}</span>
                        <span>{b.broker}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Opciones de ${b.broker}`}
                        aria-expanded={isOpen}
                        onClick={() => setBrokerDropdownOpen(isOpen ? null : b.broker)}
                        className="min-h-9 rounded-r-full py-1.5 pl-0.5 pr-3 text-xs hover:opacity-70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]"
                      >
                        ▼
                      </button>
                    </div>
                    {/* Dropdown */}
                    {isOpen && (
                      <div className="absolute left-0 top-full z-20 mt-1 w-48 max-w-[calc(100vw-2rem)] rounded-lg border border-[var(--border-color)] bg-[var(--color-surface)] py-1 shadow-lg">
                        <button
                          onClick={() => {
                            setBrokerDropdownOpen(null);
                            setEditing(null);
                          }}
                          className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--color-base-alt)]"
                        >
                          <span className="text-[var(--text-tertiary)]">+</span> Agregar inversión
                        </button>
                        {(b.broker === "InvertirOnline" || b.broker === "Portfolio Personal") && (
                          <button
                            onClick={() => {
                              setBrokerDropdownOpen(null);
                              setShowCreds(true);
                            }}
                            className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--color-base-alt)]"
                          >
                            <span className="text-[var(--text-tertiary)]">⚙</span> Configurar
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setBrokerDropdownOpen(null);
                            if (
                              b.broker === "InvertirOnline" ||
                              b.broker === "Portfolio Personal"
                            ) {
                              syncBrokerMut.mutate(b.broker);
                            } else {
                              syncAllMut.mutate();
                            }
                          }}
                          disabled={syncAllMut.isPending || syncBrokerMut.isPending}
                          className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--color-base-alt)] disabled:opacity-50"
                        >
                          <span className="text-[var(--text-tertiary)]">↻</span> Sincronizar
                        </button>
                        <div className="my-1 border-t border-[var(--border-color)]" />
                        <div className="px-3 py-2 text-xs text-[var(--text-tertiary)]">
                          <p className="mb-1 font-medium text-[var(--text-secondary)]">
                            Saldo disponible
                          </p>
                          {cashBalances?.iol.configured && b.broker === "InvertirOnline" && (
                            <p>
                              ARS:{" "}
                              {cashBalances.iol.ars !== null
                                ? formatMoney(cashBalances.iol.ars, "ARS")
                                : "—"}{" "}
                              | USD:{" "}
                              {cashBalances.iol.usd !== null
                                ? formatMoney(cashBalances.iol.usd, "USD")
                                : "—"}
                            </p>
                          )}
                          {cashBalances?.ppi.configured && b.broker === "Portfolio Personal" && (
                            <p>
                              ARS:{" "}
                              {cashBalances.ppi.ars !== null
                                ? formatMoney(cashBalances.ppi.ars, "ARS")
                                : "—"}{" "}
                              | USD:{" "}
                              {cashBalances.ppi.usd !== null
                                ? formatMoney(cashBalances.ppi.usd, "USD")
                                : "—"}
                            </p>
                          )}
                          {b.broker !== "InvertirOnline" && b.broker !== "Portfolio Personal" && (
                            <p className="text-[var(--text-tertiary)]">No disponible</p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {persons.length > 1 && (
              <div
                className="flex flex-wrap items-center gap-2"
                role="group"
                aria-label="Filtrar por persona"
              >
                <span className="text-xs font-medium text-[var(--text-secondary)]">Persona</span>
                {persons.map((p) => (
                  <FilterChip
                    key={p}
                    size="sm"
                    selected={personFilter === p}
                    onClick={() => setPersonFilter(personFilter === p ? null : p)}
                  >
                    {p}
                  </FilterChip>
                ))}
              </div>
            )}
          </div>

          {/* Composition + broker charts */}
          {totalValue > 0 && (
            <div className="grid gap-4 lg:grid-cols-2">
              <ChartCard
                title="Composición por tipo"
                subtitle={`Cartera consolidada · ${showInUsd ? "USD" : "ARS"}`}
                footer={
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                    <span>{byTypeEntries.length} tipos</span>
                    {usdRate && <span>1 USD = {formatMoney(usdRate.rate, "ARS")}</span>}
                    <span>Participación sobre el total</span>
                  </div>
                }
              >
                <div
                  className="flex flex-wrap items-center gap-2"
                  role="group"
                  aria-label="Filtrar por tipo"
                >
                  <span className="text-xs font-medium text-[var(--text-secondary)]">Tipos</span>
                  <FilterChip
                    size="sm"
                    selected={typeFilter === null}
                    onClick={() => setTypeFilter(null)}
                  >
                    Todos
                  </FilterChip>
                  {byTypeEntries.map(([type]) => (
                    <FilterChip
                      key={type}
                      size="sm"
                      selected={typeFilter === type}
                      dotColor={typeColor(type)}
                      onClick={() => setTypeFilter(typeFilter === type ? null : type)}
                    >
                      {type}
                    </FilterChip>
                  ))}
                </div>

                <ul className="mt-3 space-y-1" aria-label="Composición de la cartera por tipo">
                  {byTypeEntries.map(([type, val]) => {
                    const pctVal = (val / totalValue) * 100;
                    const color = typeColor(type);
                    const active = typeFilter === type;
                    return (
                      <li key={type}>
                        <button
                          type="button"
                          aria-pressed={active}
                          onClick={() => setTypeFilter(active ? null : type)}
                          className={`block w-full rounded-lg px-2 py-1.5 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)] ${
                            active
                              ? "bg-[var(--color-base-alt)]"
                              : "hover:bg-[var(--color-base-alt)]"
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span
                              aria-hidden="true"
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: color }}
                            />
                            <span className="min-w-0 flex-1 truncate text-sm font-medium text-[var(--text-primary)]">
                              {type}
                            </span>
                            <span className="text-xs tabular-nums text-[var(--text-secondary)]">
                              {pctVal.toFixed(1)}%
                            </span>
                            <span className="hidden text-sm font-semibold tabular-nums text-[var(--text-primary)] sm:block">
                              {toDisplayMoney(val, "ARS")}
                            </span>
                          </span>
                          <span
                            aria-hidden="true"
                            className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-[var(--color-base-alt)]"
                          >
                            <span
                              className="block h-full rounded-full transition-all duration-500"
                              style={{
                                width: `${pctVal}%`,
                                backgroundColor: color,
                                opacity: active ? 1 : 0.85,
                              }}
                            />
                          </span>
                          <span className="mt-1 block text-xs tabular-nums text-[var(--text-tertiary)] sm:hidden">
                            {toDisplayMoney(val, "ARS")}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </ChartCard>

              <ChartCard
                title="Por broker"
                subtitle="Participación de la cartera"
                footer={
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                    <span>{activeBrokerData.length} brokers</span>
                    <span>Participación sobre el total</span>
                  </div>
                }
              >
                <ul className="space-y-1" aria-label="Participación de la cartera por broker">
                  {activeBrokerData.map((b, index) => {
                    const value = b.arsValue + b.usdValue * usdRateValue;
                    const pctVal = portfolioValueArs ? (value / portfolioValueArs) * 100 : 0;
                    const color = BROKER_COLORS[index % BROKER_COLORS.length];
                    const active = brokerFilter === b.broker;
                    return (
                      <li key={b.broker}>
                        <button
                          type="button"
                          aria-pressed={active}
                          onClick={() => setBrokerFilter(active ? null : b.broker)}
                          className={`block w-full rounded-lg px-2 py-1.5 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)] ${
                            active
                              ? "bg-[var(--color-base-alt)]"
                              : "hover:bg-[var(--color-base-alt)]"
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span
                              aria-hidden="true"
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: color }}
                            />
                            <span className="min-w-0 flex-1 truncate text-sm font-medium text-[var(--text-primary)]">
                              {b.broker}
                            </span>
                            <span className="text-xs tabular-nums text-[var(--text-secondary)]">
                              {pctVal.toFixed(1)}%
                            </span>
                            <span className="hidden text-sm font-semibold tabular-nums text-[var(--text-primary)] sm:block">
                              {toDisplay(value, "ARS")}
                            </span>
                          </span>
                          <span
                            aria-hidden="true"
                            className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-[var(--color-base-alt)]"
                          >
                            <span
                              className="block h-full rounded-full transition-all duration-500"
                              style={{
                                width: `${pctVal}%`,
                                backgroundColor: color,
                                opacity: active ? 1 : 0.85,
                              }}
                            />
                          </span>
                          <span className="mt-1 block text-xs tabular-nums text-[var(--text-tertiary)] sm:hidden">
                            {toDisplay(value, "ARS")}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>

                {brokerFilter
                  ? (() => {
                      const b = brokerData.find((x) => x.broker === brokerFilter);
                      if (!b) return null;
                      const arsCost = b.arsValue - b.arsPnl;
                      const arsPnlPct = arsCost > 0 ? (b.arsPnl / arsCost) * 100 : 0;
                      return (
                        <div className="mt-3 flex flex-wrap items-center gap-4 rounded-lg bg-[var(--color-base-alt)] px-3 py-2.5">
                          <div>
                            <p className="text-xs uppercase text-[var(--text-tertiary)]">
                              Valor ARS
                            </p>
                            <p className="text-sm font-semibold text-[var(--text-primary)]">
                              {toDisplayMoney(b.arsValue, "ARS")}
                            </p>
                          </div>
                          {b.usdValue > 0 && (
                            <div>
                              <p className="text-xs uppercase text-[var(--text-tertiary)]">
                                Valor USD
                              </p>
                              <p className="text-sm font-semibold text-[var(--text-primary)]">
                                <Money amount={b.usdValue} currency="USD" />
                              </p>
                            </div>
                          )}
                          <div>
                            <p className="text-xs uppercase text-[var(--text-tertiary)]">P&L</p>
                            <p
                              className={`text-sm font-semibold ${
                                b.arsPnl >= 0
                                  ? "text-[var(--color-success-text)]"
                                  : "text-[var(--color-danger-text)]"
                              }`}
                            >
                              {b.arsPnl >= 0 ? "+" : ""}
                              {toDisplayMoney(b.arsPnl, "ARS")} ({arsPnlPct >= 0 ? "+" : ""}
                              {arsPnlPct.toFixed(1)}%)
                            </p>
                          </div>
                        </div>
                      );
                    })()
                  : topBroker && (
                      <div className="mt-3 rounded-lg bg-[var(--color-base-alt)] px-3 py-2.5 text-xs text-[var(--text-secondary)]">
                        <p>
                          <strong className="text-sm font-bold tabular-nums text-[var(--text-primary)]">
                            {topBrokerShare.toFixed(1)}%
                          </strong>{" "}
                          de la cartera está en {topBroker.broker}.
                        </p>
                        <p className="mt-0.5">
                          <strong className="text-sm font-bold tabular-nums text-[var(--text-primary)]">
                            {usdShare.toFixed(1)}%
                          </strong>{" "}
                          del total está en dólares.
                        </p>
                      </div>
                    )}
              </ChartCard>
            </div>
          )}

          {/* Holdings table */}
          <div className="card flex min-w-0 flex-col overflow-hidden">
            <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <div className="min-w-0">
                <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">Posiciones</h2>
                <p className="mt-0.5 text-xs text-[var(--text-tertiary)]">
                  {sorted.length} {sorted.length === 1 ? "posición" : "posiciones"}
                </p>
              </div>
            </header>

            <div className="overflow-y-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">Posiciones de la cartera</caption>
                <thead className="sticky top-0 z-10 flex-none border-b border-[var(--border-color)] bg-[var(--color-surface)]">
                  <tr>
                    <th
                      scope="col"
                      aria-sort={sortAria("name")}
                      className="px-2 py-3 text-left font-medium text-secondary sm:px-3"
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort("name")}
                        className="font-medium hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]"
                      >
                        Activo <SortIcon field="name" />
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={sortAria("type")}
                      className="hidden px-2 py-3 text-left font-medium text-secondary lg:table-cell"
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort("type")}
                        className="font-medium hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]"
                      >
                        Tipo <SortIcon field="type" />
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={sortAria("broker")}
                      className="hidden px-2 py-3 text-left font-medium text-secondary lg:table-cell"
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort("broker")}
                        className="font-medium hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]"
                      >
                        Broker <SortIcon field="broker" />
                      </button>
                    </th>
                    <th
                      scope="col"
                      className="hidden px-2 py-3 text-right font-medium text-secondary lg:table-cell"
                    >
                      Precio actual
                    </th>
                    <th
                      scope="col"
                      aria-sort={sortAria("current_value")}
                      className="px-1.5 py-3 text-right font-medium text-secondary sm:px-2"
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort("current_value")}
                        className="font-medium hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]"
                      >
                        Valor actual <SortIcon field="current_value" />
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={sortAria("pnl")}
                      className="hidden px-2 py-3 text-right font-medium text-secondary sm:table-cell"
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort("pnl")}
                        className="font-medium hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]"
                      >
                        P&L <SortIcon field="pnl" />
                      </button>
                    </th>
                    <th
                      scope="col"
                      className="hidden w-16 px-1 py-3 text-center font-medium text-secondary lg:table-cell"
                    >
                      Acc.
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-color">
                  {sorted.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center">
                        <p className="mb-3 text-tertiary">Sin inversiones registradas</p>
                        <button
                          type="button"
                          onClick={() => setEditing(null)}
                          className="rounded-lg bg-[var(--color-primary)] px-4 py-2 text-xs font-medium text-[var(--color-on-primary)] transition-all hover:brightness-110 active:scale-95"
                        >
                          Agregar tu primera inversión
                        </button>
                      </td>
                    </tr>
                  ) : (
                    sorted.map((inv, idx) => (
                      <tr
                        key={inv.ticker || inv.name || idx}
                        className="transition-colors hover:bg-base-alt/30"
                      >
                        <td
                          className="cursor-pointer px-2 py-3 sm:px-3"
                          onClick={() => {
                            setViewing(inv.investments[0]);
                            setViewingAggregated(inv);
                          }}
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                              {inv.ticker && (
                                <span className="mr-0 font-mono text-xs font-bold text-[var(--text-primary)]">
                                  {inv.ticker}
                                </span>
                              )}
                              <span className="font-medium text-[var(--text-primary)]">
                                {inv.name || "—"}
                              </span>
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[var(--text-tertiary)] lg:hidden">
                              <span>{inv.type || "—"}</span>
                              {inv.brokers.length > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{inv.brokers.join(" · ")}</span>
                                </>
                              )}
                              {inv.user_name && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{inv.user_name}</span>
                                </>
                              )}
                              {inv.current_price !== null && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="whitespace-nowrap">
                                    {toDisplay(inv.current_price, inv.currency)}
                                  </span>
                                </>
                              )}
                            </div>
                            <div className="mt-1 flex items-center justify-between gap-2 lg:hidden">
                              <div className="sm:hidden">
                                <PnlChip
                                  pnl={inv.pnl}
                                  pnl_pct={inv.pnl_pct}
                                  currency={inv.currency}
                                  showInUsd={showInUsd}
                                  usdRate={usdRate ?? undefined}
                                  compact
                                />
                              </div>
                              <div className="ml-auto flex items-center gap-0.5">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setEditing(inv.investments[0]);
                                  }}
                                  aria-label={`Editar ${inv.ticker || inv.name}`}
                                  className="inline-flex h-8 w-8 items-center justify-center text-[var(--text-primary)] hover:brightness-110"
                                >
                                  ✏️
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setDeleteConfirmId(inv.investments[0].id);
                                  }}
                                  aria-label={`Eliminar ${inv.ticker || inv.name}`}
                                  className="inline-flex h-8 w-8 items-center justify-center text-[var(--color-danger-text)] hover:brightness-110"
                                >
                                  🗑️
                                </button>
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="hidden px-2 py-3 lg:table-cell">
                          <span
                            className="inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-medium text-[var(--text-primary)]"
                            style={{
                              backgroundColor: `color-mix(in srgb, ${typeColor(inv.type)} 14%, transparent)`,
                            }}
                          >
                            <span
                              aria-hidden="true"
                              className="h-1.5 w-1.5 shrink-0 rounded-full"
                              style={{ backgroundColor: typeColor(inv.type) }}
                            />
                            {inv.type || "—"}
                          </span>
                        </td>
                        <td className="hidden px-2 py-3 lg:table-cell">
                          <div className="flex flex-wrap gap-1">
                            {inv.user_name && (
                              <span className="inline-block rounded bg-[var(--color-primary)]/10 px-1.5 py-0.5 text-xs text-[var(--color-primary-strong)] dark:text-[var(--text-primary)]">
                                {inv.user_name}
                              </span>
                            )}
                            {inv.brokers.map((b) => (
                              <span
                                key={b}
                                className="inline-block rounded bg-base-alt px-1.5 py-0.5 text-xs text-tertiary"
                              >
                                {b}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="hidden whitespace-nowrap px-2 py-3 text-right text-sm text-secondary lg:table-cell">
                          {inv.current_price !== null
                            ? toDisplayMoney(inv.current_price, inv.currency)
                            : "—"}
                        </td>
                        <td className="whitespace-nowrap px-1.5 py-3 text-right font-semibold text-[var(--text-primary)] sm:px-2">
                          {inv.current_value !== null ? (
                            toDisplayMoney(inv.current_value, inv.currency)
                          ) : (
                            <span className="font-normal text-tertiary">—</span>
                          )}
                        </td>
                        <td className="hidden whitespace-nowrap px-2 py-3 text-right sm:table-cell">
                          <PnlChip
                            pnl={inv.pnl}
                            pnl_pct={inv.pnl_pct}
                            currency={inv.currency}
                            showInUsd={showInUsd}
                            usdRate={usdRate ?? undefined}
                          />
                        </td>
                        <td className="hidden px-1 py-3 lg:table-cell">
                          <div className="flex items-center justify-center gap-0.5 sm:gap-1">
                            <button
                              type="button"
                              onClick={() => setEditing(inv.investments[0])}
                              aria-label={`Editar ${inv.ticker || inv.name}`}
                              className="inline-flex h-8 w-8 items-center justify-center text-[var(--text-primary)] hover:brightness-110"
                            >
                              ✏️
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteConfirmId(inv.investments[0].id)}
                              aria-label={`Eliminar ${inv.ticker || inv.name}`}
                              className="inline-flex h-8 w-8 items-center justify-center text-[var(--color-danger-text)] hover:brightness-110"
                            >
                              🗑️
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="border-t border-[var(--border-color)] px-4 py-2 text-xs text-[var(--text-tertiary)]">
              P&L no realizado · valuación actual
            </div>
          </div>
        </PageState>
      )}

      {editing !== undefined && (
        <InvestmentModal
          initial={editing}
          onClose={() => setEditing(undefined)}
          onSave={handleSave}
          defaultBroker={editing === null ? brokerFilter : undefined}
          knownBrokers={brokers}
        />
      )}

      <InvestmentDetailModal
        isOpen={viewing !== null}
        investment={viewing}
        allInvestments={viewingAggregated?.investments}
        onClose={() => {
          setViewing(null);
          setViewingAggregated(null);
        }}
        onEdit={(inv) => {
          setViewing(null);
          setViewingAggregated(null);
          setEditing(inv);
        }}
      />

      {showCreds && (
        <CredentialsModal
          settings={settings}
          onClose={() => setShowCreds(false)}
          onSaved={() => queryClient.invalidateQueries({ queryKey: ["settings"] })}
        />
      )}

      {deleteConfirmId !== null && (
        <ConfirmDialog
          isOpen={true}
          title="Eliminar inversión"
          message="¿Estás seguro de eliminar esta inversión? Esta acción no se puede deshacer."
          confirmLabel="Eliminar"
          onConfirm={() => {
            deleteMut.mutate(deleteConfirmId);
          }}
          onCancel={() => setDeleteConfirmId(null)}
        />
      )}
    </div>
  );
}
