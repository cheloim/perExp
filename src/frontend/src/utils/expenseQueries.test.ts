import { describe, it, expect, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { invalidateExpenseQueries } from "./expenseQueries";

describe("expense query invalidation", () => {
  it("invalidates the list and every derived aggregate", () => {
    const queryClient = new QueryClient();
    const spy = vi.spyOn(queryClient, "invalidateQueries").mockResolvedValue();

    invalidateExpenseQueries(queryClient);

    expect(spy.mock.calls.map(([arg]) => arg?.queryKey)).toEqual([
      ["expenses-list"],
      ["expense-stats"],
    ]);
  });
});
