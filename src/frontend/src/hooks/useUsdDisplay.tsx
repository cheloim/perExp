import { useCallback, useEffect, useRef, useState } from "react";
import { getUsdRate } from "../api/client";
import Money from "../components/ui/Money";
import type { UsdRate } from "../components/investments/types";
import { formatMoney } from "../utils/format";

function isBusinessHoursARG() {
  const now = new Date();
  const argTime = new Date(
    now.toLocaleString("en-US", {
      timeZone: "America/Argentina/Buenos_Aires",
    }),
  );
  const hours = argTime.getHours();
  return hours >= 8 && hours < 19;
}

export function useUsdDisplay({ showSync }: { showSync: (text: string, ok: boolean) => void }) {
  const [showInUsd, setShowInUsd] = useState(false);
  const [usdRate, setUsdRate] = useState<UsdRate | null>(null);
  const [usdLoading, setUsdLoading] = useState(false);
  const lastUsdRateFetchRef = useRef<number>(0);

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

  return {
    showInUsd,
    setShowInUsd,
    usdRate,
    usdLoading,
    handleToggleUsd,
    toDisplay,
    toDisplayMoney,
  };
}
