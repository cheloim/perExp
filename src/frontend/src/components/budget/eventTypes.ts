export interface EventExpense {
  id: number;
  description: string;
  date: string;
  amount: number;
  currency: string;
  category_name?: string | null;
  linked?: boolean;
}
