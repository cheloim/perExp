import { useMutation, useQueryClient } from "@tanstack/react-query";
import { deleteBudgetEvent } from "../api/client";

export function useDeleteBudgetEvent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteBudgetEvent(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["budget-events"] }),
  });
}
