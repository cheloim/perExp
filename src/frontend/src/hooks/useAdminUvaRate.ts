import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { refreshUvaRate } from "../api/client";
import { getUvaRate } from "../api/loans";
import { formatMoney } from "../utils/money";

export function useAdminUvaRate() {
  const queryClient = useQueryClient();
  const [uvaMessage, setUvaMessage] = useState<string | null>(null);

  const {
    data: uva,
    isLoading: uvaLoading,
    isError: uvaError,
  } = useQuery({
    queryKey: ["uva-rate"],
    queryFn: getUvaRate,
    retry: false,
  });

  const refreshUvaMut = useMutation({
    mutationFn: refreshUvaRate,
    onSuccess: (data) => {
      setUvaMessage(
        data.refreshed
          ? `UVA actualizada: ${formatMoney(data.value)} (${data.date}).`
          : `BCRA no respondió. Se mantiene el último valor: ${formatMoney(data.value)} (${data.date}).`,
      );
      queryClient.invalidateQueries({ queryKey: ["uva-rate"] });
      queryClient.invalidateQueries({ queryKey: ["loans"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: () => {
      setUvaMessage("No se pudo actualizar la UVA. Revisá la conexión con BCRA.");
    },
  });

  return { uva, uvaLoading, uvaError, uvaMessage, refreshUvaMut };
}
