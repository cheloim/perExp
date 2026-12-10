import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { Bar, XAxis, Tooltip, ResponsiveContainer, Cell, BarChart } from "recharts";
import {
  getInstallmentsDashboard,
  getInstallmentsMonthlyLoad,
  getScheduledExpenses,
  executeScheduledExpense,
  getRecurringExpenses,
  pauseRecurringExpense,
  deleteRecurringExpense,
  updateRecurringExpense,
} from "../api/client";
import { formatMoney, formatMoneyTotals, formatDateDMY, MONTHS_ES_SHORT } from "../utils/format";
import AutoDetectedBanner from "../components/AutoDetectedBanner";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { DetailModal } from "../components/DetailModal";
import ChartCard from "../components/ui/ChartCard";
import FilterChip from "../components/ui/FilterChip";
import PageHeader from "../components/ui/PageHeader";
import PageState from "../components/ui/PageState";
import { QueryErrorBanner } from "../components/ui/QueryState";
import Skeleton, { SkeletonCard, SkeletonRow } from "../components/ui/Skeleton";
import SummaryBar from "../components/ui/SummaryBar";
import type { SummaryItem } from "../components/ui/SummaryBar";

type PaymentItem = {
  id: string | number;
  type: "installment" | "recurring";
  description: string;
  amount: number;
  currency: string;
  category_name: string | null;
  category_color: string | null;
  next_date: string | null;
  installment_info: string;
  recurring_id?: number;
  is_active?: boolean;
};

function monthShortLabel(month: string): string {
  const [year, monthNumber] = month.split("-").map(Number);
  const name = MONTHS_ES_SHORT[monthNumber - 1] ?? month;
  return `${name} ${year}`;
}

export default function InstallmentsPage() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const [showCompleted, setShowCompleted] = useState(false);
  const [showPaused, setShowPaused] = useState(false);
  const [selectedItem, setSelectedItem] = useState<PaymentItem | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editAmount, setEditAmount] = useState("");
  const [editDate, setEditDate] = useState("");
  const [listFilter, setListFilter] = useState<"all" | "cuotas" | "recurrentes">(
    searchParams.get("filter") === "recurring" ? "recurrentes" : "all",
  );
  const [deleteRecurringId, setDeleteRecurringId] = useState<number | null>(null);

  const {
    data: installmentsData,
    isLoading: installmentsLoading,
    isError: installmentsError,
    refetch: refetchInstallments,
  } = useQuery({
    queryKey: ["installments"],
    queryFn: getInstallmentsDashboard,
    staleTime: 60_000,
  });

  const {
    data: monthlyLoadData,
    isLoading: monthlyLoadLoading,
    isError: monthlyLoadError,
    refetch: refetchMonthlyLoad,
  } = useQuery({
    queryKey: ["installments-monthly-load"],
    queryFn: getInstallmentsMonthlyLoad,
    staleTime: 60_000,
  });

  const {
    data: recurringData,
    isLoading: recurringLoading,
    isError: recurringError,
    refetch: refetchRecurring,
  } = useQuery({
    queryKey: ["recurring", "all"],
    queryFn: () => getRecurringExpenses("all"),
    staleTime: 60_000,
  });

  const groups = useMemo(() => installmentsData ?? [], [installmentsData]);
  const monthlyLoad = useMemo(() => monthlyLoadData ?? [], [monthlyLoadData]);
  const recurringExpenses = useMemo(() => recurringData ?? [], [recurringData]);

  const refetchAll = () => {
    void refetchInstallments();
    void refetchMonthlyLoad();
    void refetchRecurring();
  };
  const isInitialLoading = installmentsLoading || monthlyLoadLoading || recurringLoading;
  const hasError = installmentsError || monthlyLoadError || recurringError;

  const activeGroups = groups.filter((g) => g.remaining_installments > 0);
  const activeRecurring = recurringExpenses.filter((r) => r.is_active);
  const pausedRecurring = recurringExpenses.filter((r) => !r.is_active);

  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const currentMonthData = monthlyLoad.find((e) => e.month === currentMonth);
  const currentMonthTotal = currentMonthData?.total ?? 0;
  const currentMonthUsd = currentMonthData?.by_currency?.USD ?? 0;
  const currentMonthCount = currentMonthData?.count ?? 0;

  const pendingRows = activeGroups.map((g) => ({
    amount: g.installment_amount * g.remaining_installments,
    currency: g.currency,
  }));
  const recurringCount = activeRecurring.length;

  // Build unified payment list
  const allPayments = useMemo(() => {
    const items: PaymentItem[] = [];

    for (const g of activeGroups) {
      items.push({
        id: g.installment_group_id,
        type: "installment",
        description: g.description,
        amount: g.installment_amount,
        currency: g.currency,
        category_name: g.category_name,
        category_color: g.category_color,
        next_date: g.next_date,
        installment_info: `Cuota ${g.installment_total - g.remaining_installments + 1}/${g.installment_total}`,
      });
    }

    const recurringToShow = showPaused ? recurringExpenses : activeRecurring;
    for (const r of recurringToShow) {
      items.push({
        id: `rec-${r.id}`,
        type: "recurring",
        description: r.merchant_key || r.description,
        amount: r.amount,
        currency: r.currency,
        category_name: "Suscripciones",
        category_color: "var(--gnome-purple-3)",
        next_date: r.next_charge_date || null,
        installment_info: r.frequency === "monthly" ? "Mensual" : r.frequency,
        recurring_id: r.id,
        is_active: r.is_active,
      });
    }

    return items.sort((a, b) => {
      if (!a.next_date) return 1;
      if (!b.next_date) return -1;
      return a.next_date.localeCompare(b.next_date);
    });
  }, [activeGroups, activeRecurring, recurringExpenses, showPaused]);

  // Filtered payments based on listFilter
  const filteredPayments = useMemo(() => {
    if (listFilter === "cuotas") return allPayments.filter((p) => p.type === "installment");
    if (listFilter === "recurrentes") return allPayments.filter((p) => p.type === "recurring");
    return allPayments;
  }, [allPayments, listFilter]);

  // Monthly commitment by category, from the same unified payment list.
  const categoryData = useMemo(() => {
    const catMap: Record<string, { name: string; currency: string; value: number; color: string }> =
      {};
    for (const item of allPayments) {
      const name = item.category_name || "Sin categoría";
      const currency = item.currency || "ARS";
      const key = `${name}|${currency}`;
      if (!catMap[key]) {
        catMap[key] = {
          name,
          currency,
          value: 0,
          color: item.category_color || "var(--gnome-purple-3)",
        };
      }
      catMap[key].value += item.amount;
    }
    const total = Object.values(catMap).reduce((s, c) => s + c.value, 0);
    return Object.entries(catMap)
      .map(([key, data]) => ({
        key,
        name: data.name,
        currency: data.currency,
        value: data.value,
        color: data.color,
        percentage: total > 0 ? Math.round((data.value / total) * 100) : 0,
      }))
      .sort((a, b) => b.value - a.value);
  }, [allPayments]);

  const pendingInstallments = activeGroups.reduce(
    (total, group) => total + group.remaining_installments,
    0,
  );
  const nextPayment = allPayments.find((payment) => payment.next_date) ?? null;
  const nextPaymentDate = nextPayment?.next_date ?? null;
  const nextPaymentLabel = nextPaymentDate
    ? (() => {
        const [, monthNumber, day] = nextPaymentDate.slice(0, 10).split("-").map(Number);
        const monthName = MONTHS_ES_SHORT[monthNumber - 1];
        return day && monthName ? `${day} ${monthName.toLowerCase()}` : nextPaymentDate;
      })()
    : "—";
  const peakLoad = monthlyLoad.reduce<(typeof monthlyLoad)[number] | null>(
    (peak, entry) => (!peak || entry.total > peak.total ? entry : peak),
    null,
  );

  const summaryItems: SummaryItem[] = [
    {
      label: "Este mes",
      value: formatMoney(currentMonthTotal, "ARS"),
      meta: `${currentMonthCount} ${currentMonthCount === 1 ? "cuota" : "cuotas"}${
        currentMonthUsd > 0 ? ` · incl. ${formatMoney(currentMonthUsd, "USD")}` : ""
      }`,
    },
    {
      label: "Pendiente",
      value: formatMoneyTotals(pendingRows),
      meta: `${pendingInstallments} cuotas en ${activeGroups.length} ${
        activeGroups.length === 1 ? "grupo" : "grupos"
      }`,
    },
    {
      label: "Recurrentes",
      value: formatMoneyTotals(activeRecurring),
      meta: `${recurringCount} ${recurringCount === 1 ? "activa" : "activas"}`,
    },
    {
      label: "Próximo pago",
      value: nextPaymentLabel,
      meta: nextPayment?.description ?? "Sin pagos pendientes",
    },
  ];

  // Scheduled expenses for selected group
  const { data: scheduledForGroup = [] } = useQuery({
    queryKey: ["scheduled-expenses", selectedItem?.id],
    queryFn: () =>
      getScheduledExpenses({
        installment_group_id: selectedItem?.id as string,
        status: "PENDING",
      }),
    enabled: !!selectedItem && selectedItem.type === "installment",
  });

  const executeMut = useMutation({
    mutationFn: executeScheduledExpense,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["installments"] });
      queryClient.invalidateQueries({ queryKey: ["scheduled-expenses"] });
    },
  });

  const handlePauseRecurring = async (id: number) => {
    await pauseRecurringExpense(id);
    queryClient.invalidateQueries({ queryKey: ["recurring"] });
  };

  const handleDeleteRecurring = async (id: number) => {
    setDeleteRecurringId(id);
  };

  const confirmDeleteRecurring = async () => {
    if (deleteRecurringId) {
      await deleteRecurringExpense(deleteRecurringId);
      queryClient.invalidateQueries({ queryKey: ["recurring"] });
      setDeleteRecurringId(null);
      closeModal();
    }
  };

  const updateRecurringMut = useMutation({
    mutationFn: ({ id, data }: { id: number; data: any }) => updateRecurringExpense(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["recurring"] });
      closeModal();
    },
  });

  const openGestionar = (item: PaymentItem) => {
    setSelectedItem(item);
    setEditAmount(item.amount.toString());
    setEditDate(item.next_date || "");
    setShowModal(true);
  };

  const closeModal = () => {
    setSelectedItem(null);
    setShowModal(false);
  };

  if (isInitialLoading) {
    return (
      <PageState
        state="loading"
        skeleton={
          <div className="space-y-6">
            <div className="space-y-2">
              <Skeleton className="h-8 w-48" variant="text" />
              <Skeleton className="h-4 w-72 max-w-full" variant="text" />
            </div>
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <SkeletonCard key={i} lines={2} />
              ))}
            </div>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <SkeletonCard lines={6} />
              <SkeletonCard lines={6} />
            </div>
            <div className="space-y-1">
              {Array.from({ length: 5 }).map((_, i) => (
                <SkeletonRow key={i} />
              ))}
            </div>
          </div>
        }
      />
    );
  }

  if (hasError && groups.length === 0 && recurringExpenses.length === 0) {
    return (
      <PageState
        state="error"
        onRetry={refetchAll}
        errorMessage="No pudimos cargar los gastos programados."
      />
    );
  }

  if (groups.length === 0 && recurringExpenses.length === 0) {
    return (
      <PageState
        state="empty"
        emptyTitle="Sin gastos programados"
        emptyDescription="Importá extractos con cuotas o agregá suscripciones para ver la proyección."
      />
    );
  }

  return (
    <div className="space-y-8">
      {hasError && (
        <QueryErrorBanner
          message="No pudimos actualizar los gastos programados. Mostramos los últimos datos disponibles."
          onRetry={refetchAll}
        />
      )}

      {/* Auto-detected recurring expenses banner */}
      <AutoDetectedBanner />

      {/* Header */}
      <PageHeader
        title="Programados"
        subtitle="Cuotas y suscripciones de los próximos meses"
        actions={
          <button
            onClick={() => setShowCompleted(!showCompleted)}
            aria-pressed={showCompleted}
            className="gnome-btn-secondary-round max-md:w-full"
          >
            {showCompleted ? "Ocultar completadas" : "Mostrar completadas"}
          </button>
        }
      />

      <SummaryBar items={summaryItems} ariaLabel="Resumen de pagos programados" />

      {/* Charts */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <ChartCard
          title="Carga mensual"
          subtitle="Cuotas proyectadas · ARS"
          className={categoryData.length === 0 ? "lg:col-span-2" : ""}
          legend={
            <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-secondary)]">
              <li className="inline-flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: "var(--chart-neutral, var(--text-tertiary))" }}
                  aria-hidden="true"
                />
                Cuota mensual
              </li>
              <li className="inline-flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: "var(--color-primary)" }}
                  aria-hidden="true"
                />
                Mes actual
              </li>
            </ul>
          }
          footer={
            peakLoad && peakLoad.total > 0
              ? `Pico: ${monthShortLabel(peakLoad.month)} · ${formatMoney(peakLoad.total, "ARS")}`
              : undefined
          }
        >
          {monthlyLoad.length === 0 ? (
            <p className="flex h-[180px] items-center justify-center text-sm text-[var(--text-tertiary)]">
              Sin pagos proyectados
            </p>
          ) : (
            <div className="min-w-0">
              <ResponsiveContainer width="100%" height={180}>
                <BarChart data={monthlyLoad} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <XAxis
                    dataKey="month"
                    tick={{ fontSize: 12, fill: "var(--chart-text)" }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => {
                      const [, m] = String(v).split("-");
                      return MONTHS_ES_SHORT[parseInt(m, 10) - 1];
                    }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--chart-tooltip-bg)",
                      borderColor: "var(--chart-tooltip-border)",
                      color: "var(--chart-tooltip-text)",
                    }}
                    labelFormatter={(v) => monthShortLabel(String(v))}
                    formatter={(v) => [formatMoney(Number(v ?? 0), "ARS"), "Carga"]}
                  />
                  <Bar dataKey="total" radius={[4, 4, 0, 0]}>
                    {monthlyLoad.map((entry, index) => (
                      <Cell
                        key={index}
                        fill={
                          entry.is_current
                            ? "var(--color-primary)"
                            : "var(--chart-neutral, var(--text-tertiary))"
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
              <table className="sr-only">
                <caption>Carga mensual de cuotas</caption>
                <thead>
                  <tr>
                    <th scope="col">Mes</th>
                    <th scope="col">Carga</th>
                  </tr>
                </thead>
                <tbody>
                  {monthlyLoad.map((entry) => (
                    <tr key={entry.month}>
                      <th scope="row">{monthShortLabel(entry.month)}</th>
                      <td>{formatMoney(entry.total, "ARS")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </ChartCard>

        {categoryData.length > 0 && (
          <ChartCard
            title="Por categoría"
            subtitle="Compromisos mensuales"
            footer={`${categoryData.length} ${
              categoryData.length === 1 ? "categoría" : "categorías"
            } · 100% de la carga mensual`}
          >
            <ul className="space-y-3" aria-label="Compromisos mensuales por categoría">
              {categoryData.map((cat) => (
                <li key={cat.key} className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 flex-shrink-0 rounded-full"
                      style={{ backgroundColor: cat.color }}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate text-sm text-[var(--text-primary)]">
                      {cat.name}
                    </span>
                    <span className="flex-shrink-0 text-xs tabular-nums text-[var(--text-tertiary)]">
                      {cat.percentage}%
                    </span>
                    <span className="flex-shrink-0 text-sm tabular-nums text-[var(--text-primary)]">
                      {formatMoney(cat.value, cat.currency)}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 min-w-0 overflow-hidden rounded-full bg-[var(--color-base-alt)]">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.max(cat.percentage, 2)}%`,
                        backgroundColor: cat.color,
                      }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </ChartCard>
        )}
      </div>

      {/* Próximos pagos: Unified list sorted by date */}
      <div className="card p-5">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold text-primary">Próximos pagos</h2>
            <p className="text-xs text-tertiary">
              Mostrando {filteredPayments.length} de {allPayments.length} · por fecha
            </p>
          </div>
        </div>

        {/* Filter buttons */}
        <div
          role="group"
          aria-label="Filtrar pagos"
          className="flex flex-wrap items-center gap-2 mb-3"
        >
          <FilterChip
            selected={listFilter === "all"}
            onClick={() => setListFilter("all")}
            count={allPayments.length}
          >
            Todos
          </FilterChip>
          <FilterChip
            selected={listFilter === "cuotas"}
            onClick={() => setListFilter("cuotas")}
            count={allPayments.filter((p) => p.type === "installment").length}
            dotColor="var(--gnome-blue-5)"
          >
            Cuotas
          </FilterChip>
          <FilterChip
            selected={listFilter === "recurrentes"}
            onClick={() => setListFilter("recurrentes")}
            count={allPayments.filter((p) => p.type === "recurring").length}
            dotColor="var(--gnome-purple-3)"
          >
            Recurrentes
          </FilterChip>
          {pausedRecurring.length > 0 && (
            <FilterChip
              selected={showPaused}
              onClick={() => setShowPaused(!showPaused)}
              count={pausedRecurring.length}
            >
              Mostrar pausadas
            </FilterChip>
          )}
        </div>

        {filteredPayments.length === 0 ? (
          <p className="text-sm text-tertiary py-4 text-center">Sin pagos próximos</p>
        ) : (
          <div className="space-y-1">
            {filteredPayments.map((item) => {
              const isPaused = item.type === "recurring" && item.is_active === false;
              const isInstallment = item.type === "installment";
              return (
                <button
                  key={item.id}
                  onClick={() => openGestionar(item)}
                  className={`w-full min-h-[44px] flex items-center justify-between py-3 px-3 rounded-lg transition hover:ring-1 hover:ring-[var(--border-color)] ${
                    isPaused ? "opacity-50" : ""
                  } ${isInstallment ? "bg-gnomeBlue5/5" : "bg-gnomePurple5/5"}`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm font-bold flex-shrink-0 ${
                        isInstallment
                          ? "bg-[var(--gnome-blue-1)]/20 text-[var(--gnome-blue-5)]"
                          : "bg-[var(--gnome-purple-1)]/20 text-[var(--gnome-purple-3)]"
                      }`}
                    >
                      {item.description.charAt(0)}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-primary truncate">
                          {item.description}
                        </p>
                        {item.category_name && (
                          <span className="flex items-center gap-1 flex-shrink-0">
                            <span
                              className="w-2 h-2 rounded-full"
                              style={{
                                backgroundColor: item.category_color || "var(--gnome-purple-3)",
                              }}
                            />
                            <span className="text-xs text-tertiary">{item.category_name}</span>
                          </span>
                        )}
                        {isPaused && (
                          <span className="text-xs text-[var(--gnome-yellow-4)] font-medium flex-shrink-0">
                            PAUSADO
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-tertiary">
                        {item.installment_info}
                        {item.next_date && (
                          <span className="ml-2">· Próx: {formatDateDMY(item.next_date)}</span>
                        )}
                      </p>
                    </div>
                  </div>
                  <span className="text-sm font-medium text-primary flex-shrink-0">
                    {formatMoney(item.amount, item.currency)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Gestionar Modal */}
      {selectedItem && (
        <DetailModal
          isOpen={showModal}
          onClose={closeModal}
          title={selectedItem.description}
          subtitle={selectedItem.type === "installment" ? "Cuota" : "Suscripción"}
          size="md"
          footer={
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {selectedItem.type === "recurring" && (
                  <>
                    <button
                      onClick={() => {
                        handlePauseRecurring(selectedItem.recurring_id!);
                        closeModal();
                      }}
                      className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline"
                    >
                      {selectedItem.is_active ? "Pausar" : "Reanudar"}
                    </button>
                    <span className="text-[var(--border-color)]">·</span>
                    <button
                      onClick={() => handleDeleteRecurring(selectedItem.recurring_id!)}
                      className="text-xs text-[var(--gnome-red-4)] hover:underline"
                    >
                      Eliminar
                    </button>
                  </>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button onClick={closeModal} className="gnome-btn-secondary text-xs">
                  Cerrar
                </button>
                {selectedItem.type === "recurring" && (
                  <button
                    onClick={() => {
                      updateRecurringMut.mutate({
                        id: selectedItem.recurring_id!,
                        data: {
                          amount: parseFloat(editAmount),
                          next_charge_date: editDate,
                        },
                      });
                    }}
                    className="gnome-btn-primary-strong text-xs"
                  >
                    Guardar
                  </button>
                )}
              </div>
            </div>
          }
        >
          {/* Info grid */}
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm mb-4">
            <div>
              <p className="text-[var(--text-tertiary)] text-xs uppercase">Monto</p>
              <p className="font-medium text-[var(--text-primary)]">
                {formatMoney(selectedItem.amount, selectedItem.currency)}
              </p>
            </div>
            {selectedItem.category_name && (
              <div>
                <p className="text-[var(--text-tertiary)] text-xs uppercase">Categoría</p>
                <p className="text-[var(--text-primary)]">{selectedItem.category_name}</p>
              </div>
            )}
            {selectedItem.next_date && (
              <div>
                <p className="text-[var(--text-tertiary)] text-xs uppercase">Próximo pago</p>
                <p className="text-[var(--text-primary)]">
                  {formatDateDMY(selectedItem.next_date)}
                </p>
              </div>
            )}
            <div>
              <p className="text-[var(--text-tertiary)] text-xs uppercase">Tipo</p>
              <p className="text-[var(--text-primary)]">{selectedItem.installment_info}</p>
            </div>
          </div>

          {/* Scheduled payments for installments */}
          {selectedItem.type === "installment" && scheduledForGroup.length > 0 && (
            <div className="mb-4">
              <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-2">
                Próximos pagos ({scheduledForGroup.length})
              </h3>
              <div className="divide-y divide-[var(--border-color)]">
                {scheduledForGroup.slice(0, 5).map((payment: any) => (
                  <div key={payment.id} className="flex items-center justify-between py-2">
                    <div>
                      <p className="text-sm text-[var(--text-primary)]">
                        Cuota {payment.installment_number}/{payment.installment_total}
                      </p>
                      <p className="text-xs text-[var(--text-tertiary)]">
                        {formatDateDMY(payment.scheduled_date)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-[var(--text-primary)]">
                        {formatMoney(payment.amount, payment.currency)}
                      </span>
                      <button
                        onClick={() => executeMut.mutate(payment.id)}
                        className="text-xs text-[var(--color-primary-strong)] hover:underline"
                      >
                        Ejecutar
                      </button>
                    </div>
                  </div>
                ))}
                {scheduledForGroup.length > 5 && (
                  <p className="text-xs text-[var(--text-tertiary)] py-2 text-center">
                    +{scheduledForGroup.length - 5} más...
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Edit form for recurring */}
          {selectedItem.type === "recurring" && (
            <div className="mb-4">
              <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-3">Editar</h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="recurring-amount"
                    className="text-xs font-medium text-[var(--text-secondary)] mb-1.5 block"
                  >
                    Monto
                  </label>
                  <input
                    id="recurring-amount"
                    type="number"
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    className="input w-full"
                  />
                </div>
                <div>
                  <label
                    htmlFor="recurring-next-date"
                    className="text-xs font-medium text-[var(--text-secondary)] mb-1.5 block"
                  >
                    Próximo cargo
                  </label>
                  <input
                    id="recurring-next-date"
                    type="date"
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="input w-full"
                  />
                </div>
              </div>
            </div>
          )}
        </DetailModal>
      )}

      {/* Confirm delete recurring */}
      <ConfirmDialog
        isOpen={deleteRecurringId !== null}
        title="Eliminar gasto recurrente"
        message="¿Eliminar esta suscripción permanentemente? Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        onConfirm={confirmDeleteRecurring}
        onCancel={() => setDeleteRecurringId(null)}
        variant="danger"
      />
    </div>
  );
}
