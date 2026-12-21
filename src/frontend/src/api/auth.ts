import { api } from "./http";
import type { AuthToken, User } from "../types";

// Auth
export const login = (email: string, password: string) =>
  api.post<AuthToken>("/auth/login", { email, password }).then((r) => r.data);

export const register = (full_name: string, email: string, password: string) =>
  api.post<AuthToken>("/auth/register", { full_name, email, password }).then((r) => r.data);

export const oauthCallback = (provider: string, code: string) =>
  api.post<AuthToken>("/auth/oauth/callback", { provider, code }).then((r) => r.data);

export const telegramWebAppLogin = (initData: string) =>
  api.post<AuthToken>("/auth/telegram/webapp", { init_data: initData }).then((r) => r.data);

export const telegramWidgetLogin = (data: {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  auth_date: string;
  hash: string;
}) => api.post<AuthToken>("/auth/telegram/login-widget", data).then((r) => r.data);

export const createTelegramOidcState = () =>
  api.get<{ state: string }>("/auth/telegram/state").then((r) => r.data.state);

export const exchangeTelegramOidcCode = (code: string) =>
  api.post<AuthToken>("/auth/telegram/exchange", { code }).then((r) => r.data);

export const telegramOidcLogin = (code: string, redirectUri: string) =>
  api
    .post<AuthToken>("/auth/telegram/oidc", { code, redirect_uri: redirectUri })
    .then((r) => r.data);

export const telegramOidcLink = (code: string, redirectUri: string) =>
  api.post("/auth/telegram/link", { code, redirect_uri: redirectUri }).then((r) => r.data);

export const telegramWebAppLink = (initData: string) =>
  api.post("/auth/telegram/link-webapp", { init_data: initData }).then((r) => r.data);

export const getTelegramDeepLink = () =>
  api
    .get<{
      deep_link: string;
      telegram_key: string;
      expires_in_seconds: number;
    }>("/auth/me/telegram-deep-link")
    .then((r) => r.data);

export const getMe = () => api.get<User>("/auth/me").then((r) => r.data);

export const markOnboardingCompleted = () =>
  api.put<User>("/auth/me/onboarding").then((r) => r.data);

export const dismissWhatsNew = (version: string) =>
  api.put<User>("/auth/me/whats-new-dismiss", { version }).then((r) => r.data);

export const changePassword = (current_password: string, new_password: string) =>
  api.put("/auth/password", { current_password, new_password });

export const deleteMyAccount = (current_password: string) =>
  api.delete("/auth/me", { data: { current_password } });

export const forgotPassword = (email: string) =>
  api.post("/auth/forgot-password", { email }).then((r) => r.data);

export const resetPassword = (token: string, new_password: string) =>
  api.post("/auth/reset-password", { token, new_password }).then((r) => r.data);

export const forceChangePassword = (token: string, new_password: string) =>
  api.post<AuthToken>("/auth/force-change-password", { token, new_password }).then((r) => r.data);

export const getTelegramKey = () =>
  api.get<{ telegram_key: string }>("/auth/me/telegram-key").then((r) => r.data);
export const getTelegramStatus = () =>
  api.get<{ connected: boolean }>("/auth/me/telegram-status").then((r) => r.data);
export const regenerateTelegramKey = () =>
  api.post<{ telegram_key: string }>("/auth/me/telegram-key/regenerate").then((r) => r.data);

// MFA
export const getMfaStatus = () => api.get<{ enabled: boolean }>("/mfa/status").then((r) => r.data);

export const setupMfa = () =>
  api.post<{ secret: string; qr_code: string }>("/mfa/setup").then((r) => r.data);

export const verifyMfa = (code: string) => api.post("/mfa/verify", { code }).then((r) => r.data);

export const disableMfa = (code: string) => api.post("/mfa/disable", { code }).then((r) => r.data);

export const loginMfa = (token: string, code: string) =>
  api.post<AuthToken>("/auth/login/mfa", { token, code }).then((r) => r.data);
