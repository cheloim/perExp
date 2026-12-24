import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getFeatureFlags, setFeatureFlag } from "../api/client";

export function useAdminFeatureFlags() {
  const queryClient = useQueryClient();

  const { data: flagsData } = useQuery({
    queryKey: ["admin-feature-flags"],
    queryFn: getFeatureFlags,
  });

  const updateFlagMut = useMutation({
    mutationFn: ({ key, value }: { key: string; value: string }) => setFeatureFlag(key, value),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-feature-flags"] }),
  });

  const flags = flagsData?.flags ?? [];

  return { flags, updateFlagMut };
}
