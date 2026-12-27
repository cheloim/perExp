import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  blockUser,
  getAdminUsers,
  requestImpersonation,
  sendNotificationToUser,
  toggleAdmin,
  unblockUser,
  unlockUser,
} from "../api/client";
import type { AdminUser } from "../types";

export function useAdminUsers(search: string, page: number, onNotifySent: () => void) {
  const queryClient = useQueryClient();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin-users", search, page],
    queryFn: () => getAdminUsers({ search, page, per_page: 50 }),
  });

  const blockMut = useMutation({
    mutationFn: ({ id, reason }: { id: number; reason: string }) => blockUser(id, reason),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-users"] }),
  });

  const unblockMut = useMutation({
    mutationFn: (id: number) => unblockUser(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-users"] }),
  });

  const toggleAdminMut = useMutation({
    mutationFn: (id: number) => toggleAdmin(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-users"] }),
  });

  const impersonateMut = useMutation({
    mutationFn: (id: number) => requestImpersonation(id),
    onSuccess: () => {
      alert("Solicitud de impersonación enviada. Esperando aceptación del usuario.");
    },
  });

  const notifyMut = useMutation({
    mutationFn: ({ id, title, body }: { id: number; title: string; body: string }) =>
      sendNotificationToUser(id, title, body),
    onSuccess: onNotifySent,
  });

  const unlockMut = useMutation({
    mutationFn: (id: number) => unlockUser(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-users"] }),
  });

  const users: AdminUser[] = data?.users ?? [];
  const total = data?.total ?? 0;

  return {
    users,
    total,
    isLoading,
    isError,
    refetch,
    blockMut,
    unblockMut,
    toggleAdminMut,
    impersonateMut,
    notifyMut,
    unlockMut,
  };
}
