import { useState } from "react";

export type SortField = "date" | "category" | "bank" | "person" | "amount";
export type SortDir = "asc" | "desc";

/**
 * Sort state for the expenses table. Date, amount and category are ordered by
 * the API over the whole filtered dataset; bank/person stay client-side.
 */
export function useExpenseSort() {
  const [sort, setSort] = useState<{ field: SortField; dir: SortDir }>({
    field: "date",
    dir: "desc",
  });

  const handleSort = (field: SortField) => {
    setSort((current) => ({
      field,
      dir: current.field === field && current.dir === "asc" ? "desc" : "asc",
    }));
  };

  // Date, amount and category are ordered by the API over the whole filtered
  // dataset. Description is encrypted and is not offered as a sort.
  const serverSortable =
    sort.field === "date" || sort.field === "amount" || sort.field === "category";
  const serverSortKey = serverSortable ? `${sort.field}:${sort.dir}` : "date:desc";
  const orderParams = serverSortable
    ? { sort: sort.field as "date" | "amount" | "category", direction: sort.dir }
    : {};

  return { sort, handleSort, serverSortable, serverSortKey, orderParams };
}
