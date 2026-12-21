import { useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  createInvestment,
  deleteInvestment,
  refreshManualPrices,
  syncIOL,
  syncPPI,
  updateInvestment,
} from "../api/client";
import type { Investment, InvestmentCreate } from "../types";
import type { SyncMessage } from "../components/investments/types";

interface Params {
  settings: Record<string, string | boolean>;
  invalidate: () => void;
  editing: Investment | null | undefined;
  setEditing: Dispatch<SetStateAction<Investment | null | undefined>>;
  setDeleteConfirmId: (id: number | null) => void;
}

export function useInvestmentsMutations({
  settings,
  invalidate,
  editing,
  setEditing,
  setDeleteConfirmId,
}: Params) {
  const [syncMsg, setSyncMsg] = useState<SyncMessage | null>(null);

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

  return {
    syncMsg,
    showSync,
    syncAllMut,
    syncBrokerMut,
    deleteMut,
    handleSave,
  };
}
