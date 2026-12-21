import { api } from "./http";
import type { FamilyGroup } from "../types";

// Family Group
export const getMyGroup = () => api.get<FamilyGroup | null>("/groups/me").then((r) => r.data);
export const inviteToGroup = (inviteCode: string) =>
  api.post("/groups/invite", { invite_code: inviteCode }).then((r) => r.data);
export const getMyInviteCode = () =>
  api.get<{ invite_code: string }>("/groups/my-invite-code").then((r) => r.data);
export const generateInviteCode = () =>
  api.post<{ invite_code: string }>("/groups/generate-invite-code").then((r) => r.data);
export const leaveGroup = () => api.delete("/groups/leave").then((r) => r.data);
