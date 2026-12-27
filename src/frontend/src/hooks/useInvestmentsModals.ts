import { useState } from "react";
import type { Investment } from "../types";
import type { AggregatedInvestment } from "../components/investments/types";

export function useInvestmentsModals() {
  const [editing, setEditing] = useState<Investment | null | undefined>(undefined);
  const [viewing, setViewing] = useState<Investment | null>(null);
  const [viewingAggregated, setViewingAggregated] = useState<AggregatedInvestment | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);
  const [showCreds, setShowCreds] = useState(false);

  return {
    editing,
    setEditing,
    viewing,
    setViewing,
    viewingAggregated,
    setViewingAggregated,
    deleteConfirmId,
    setDeleteConfirmId,
    showCreds,
    setShowCreds,
  };
}
