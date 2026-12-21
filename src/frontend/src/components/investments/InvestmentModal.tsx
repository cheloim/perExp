import { useEffect, useState } from "react";
import { lookupSymbol } from "../../api/client";
import type { Investment, InvestmentCreate } from "../../types";
import { CurrencyInput } from "../ui/CurrencyInput";
import Dialog from "../ui/Dialog";
import { BROKERS, INVESTMENT_TYPES } from "./investmentMeta";

export function InvestmentModal({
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
