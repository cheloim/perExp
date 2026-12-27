import { api } from "./http";
import type { Account, Card } from "../types";

// Accounts
export const getAccounts = () => api.get<Account[]>("/accounts").then((r) => r.data);
export const createAccount = (data: { name: string; type: string }) =>
  api.post<Account>("/accounts", data).then((r) => r.data);
export const updateAccount = (id: number, data: { name?: string; type?: string }) =>
  api.put<Account>(`/accounts/${id}`, data).then((r) => r.data);
export const deleteAccount = (id: number) => api.delete(`/accounts/${id}`).then((r) => r.data);

// Cards
export const getCards = () => api.get<Card[]>("/cards").then((r) => r.data);
export const createCard = (data: {
  card_name: string;
  bank?: string;
  holder?: string;
  card_type?: string;
  linked_account_id?: number | null;
}) => api.post<Card>("/cards", data).then((r) => r.data);
export const updateCard = (
  id: number,
  data: {
    card_name?: string;
    bank?: string;
    holder?: string;
    card_type?: string;
    linked_account_id?: number | null;
  },
) => api.put<Card>(`/cards/${id}`, data).then((r) => r.data);
export const deleteCard = (id: number) => api.delete(`/cards/${id}`).then((r) => r.data);
