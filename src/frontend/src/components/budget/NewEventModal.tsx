import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createBudgetEvent } from "../../api/client";
import Dialog from "../ui/Dialog";
import Field from "../ui/Field";

export function NewEventModal({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [totalAmount, setTotalAmount] = useState("");

  const createMutation = useMutation({
    mutationFn: () =>
      createBudgetEvent({
        name,
        start_date: startDate,
        end_date: endDate,
        total_amount: parseFloat(totalAmount),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["budget-events"] });
      onClose();
    },
  });

  return (
    <Dialog
      isOpen
      onClose={onClose}
      title="Nuevo evento temporal"
      size="md"
      footer={
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="gnome-btn-secondary flex-1 text-sm">
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => createMutation.mutate()}
            disabled={!name || !startDate || !endDate || !totalAmount || createMutation.isPending}
            className="gnome-btn-primary flex-1 text-sm disabled:opacity-50"
          >
            {createMutation.isPending ? "Creando..." : "Crear"}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label="Nombre" required>
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Ej: Vacaciones"
            className="input w-full"
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Inicio" required>
            <input
              type="date"
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
              className="input w-full"
            />
          </Field>
          <Field label="Fin" required>
            <input
              type="date"
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
              className="input w-full"
            />
          </Field>
        </div>
        <Field label="Presupuesto total" required>
          <input
            type="number"
            value={totalAmount}
            onChange={(event) => setTotalAmount(event.target.value)}
            className="input w-full"
          />
        </Field>
      </div>
    </Dialog>
  );
}
