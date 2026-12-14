import { useState, useEffect, useCallback } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { takePartialAuthToken } from "../auth/partialToken";
import {
  createTelegramOidcState,
  forgotPassword,
  forceChangePassword,
  login,
  loginMfa,
  register,
  storeToken,
} from "../api/client";
import { APP_NAME } from "../config";

const SPECIAL_CHARS = /[!@#$%^&*()\-_+=<>?/[\]{}|]/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const BLOCKED_DOMAINS = new Set([
  "test.com",
  "example.com",
  "fake.com",
  "email.com",
  "mail.com",
  "nomail.com",
  "noemail.com",
  "noway.com",
  "notmail.com",
  "spam.com",
  "throwaway.com",
  "trashmail.com",
  "tempmail.com",
  "temporary.com",
  "guerrillamail.com",
  "guerrillamail.net",
  "guerrillamail.org",
  "mailinator.com",
  "mailinator.net",
  "mailinator.org",
  "yopmail.com",
  "yopmail.fr",
  "yopmail.net",
  "sharklasers.com",
  "grr.la",
  "guerrillamailblock.com",
  "dispostable.com",
  "tempail.com",
  "temp-mail.org",
  "fakeinbox.com",
  "trashymail.com",
  "trashymail.net",
  "maildrop.cc",
  "discard.email",
  "discardmail.com",
  "mailnesia.com",
  "mailcatch.com",
  "tempinbox.com",
  "mohmal.com",
  "burnermail.io",
  "anonaddy.com",
]);

function validateEmail(email: string): string | null {
  if (!email.trim()) return "El email es requerido";
  if (!EMAIL_REGEX.test(email.trim())) return "El formato del email no es válido";
  const domain = email.trim().toLowerCase().split("@")[1];
  if (BLOCKED_DOMAINS.has(domain))
    return "Este dominio de email no está permitido. Usá un email real.";
  return null;
}

export default function LoginPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"login" | "register" | "forgot" | "force-change" | "mfa">(
    "login",
  );
  const [forceToken, setForceToken] = useState("");
  const [mfaToken, setMfaToken] = useState("");

  // El flujo de SSO de Grafana pasaba por el backend de Oikonomia y dejaba un
  // `oauth_resume` acá para retomar el authorize. Ese proveedor ya no existe:
  // Grafana autentica contra Google.
  // Check for ?mfa=required from OAuth callback
  const [searchParams] = useSearchParams();

  const handleSuccess = () => {
    navigate("/");
  };

  // OAuth callback contract: the partial token is in memory, never
  // in the URL and never in the full-session auth slot.
  useEffect(() => {
    if (searchParams.get("mfa") === "required") {
      const partial = takePartialAuthToken("mfa");
      if (partial) {
        setMfaToken(partial);
        setMode("mfa");
      }
    }
    if (searchParams.get("force_change") === "1") {
      const partial = takePartialAuthToken("password_change");
      if (partial) {
        setForceToken(partial);
        setMode("force-change");
      }
    }
  }, [searchParams]);

  // Show auth error from 401 redirect
  const [authRedirectError, setAuthRedirectError] = useState("");
  useEffect(() => {
    const authError = sessionStorage.getItem("auth_error");
    if (authError) {
      setAuthRedirectError(authError);
      sessionStorage.removeItem("auth_error");
    }
  }, []);

  return (
    <div className="min-h-screen bg-base flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center mb-8 gap-3">
          <div className="w-12 h-12 rounded-lg bg-[var(--color-primary)] text-[var(--color-on-primary)] flex items-center justify-center font-bold text-xl shadow-gnome">
            F
          </div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)] tracking-tight">
            {APP_NAME}
          </h1>
        </div>

        {mode === "login" && (
          <LoginForm
            onRegister={() => setMode("register")}
            onForgotPassword={() => setMode("forgot")}
            onForceChange={(token) => {
              setForceToken(token);
              setMode("force-change");
            }}
            onMfa={(token) => {
              setMfaToken(token);
              setMode("mfa");
            }}
            onSuccess={handleSuccess}
            authRedirectError={authRedirectError}
          />
        )}
        {mode === "register" && (
          <RegisterForm onLogin={() => setMode("login")} onSuccess={handleSuccess} />
        )}
        {mode === "forgot" && <ForgotPasswordForm onBack={() => setMode("login")} />}
        {mode === "force-change" && (
          <ForceChangeForm
            token={forceToken}
            onSuccess={handleSuccess}
            onBack={() => setMode("login")}
          />
        )}
        {mode === "mfa" && (
          <MfaForm
            token={mfaToken}
            onSuccess={handleSuccess}
            onForceChange={(token) => {
              setForceToken(token);
              setMode("force-change");
            }}
            onBack={() => setMode("login")}
          />
        )}
      </div>
    </div>
  );
}

function LoginForm({
  onRegister,
  onForgotPassword,
  onForceChange,
  onMfa,
  onSuccess,
  authRedirectError,
}: {
  onRegister: () => void;
  onForgotPassword: () => void;
  onForceChange: (token: string) => void;
  onMfa: (token: string) => void;
  onSuccess: () => void;
  authRedirectError?: string;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Google OAuth2 — authorization code flow (same-window redirect, no iframe/popup)
  const googleCodeClient = useCallback(() => {
    if (!window.google?.accounts?.oauth2) return null;
    return window.google.accounts.oauth2.initCodeClient({
      client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID || "",
      scope: "email profile openid",
      ux_mode: "redirect",
      redirect_uri: `${window.location.origin}/oauth/callback`,
    });
  }, []);

  const handleGoogleLogin = useCallback(() => {
    const client = googleCodeClient();
    if (client) client.requestCode();
  }, [googleCodeClient]);

  // Telegram OIDC login. The state is issued by the backend and consumed by
  // the callback, so the redirect cannot be replayed or fixed by an attacker.
  const handleTelegramOidc = useCallback(async () => {
    setError("");
    try {
      const state = await createTelegramOidcState();
      const clientId = import.meta.env.VITE_TELEGRAM_OIDC_CLIENT_ID || "";
      const redirectUri = `${window.location.origin}/api/auth/telegram/callback`;
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: "openid",
        state,
      });
      window.location.href = `https://oauth.telegram.org/auth?${params}`;
    } catch {
      setError("No se pudo iniciar sesión con Telegram. Intentá de nuevo.");
    }
  }, []);

  // Load GIS script
  useEffect(() => {
    if (window.google?.accounts?.oauth2) return;
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    document.head.appendChild(script);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const emailError = validateEmail(email);
    if (emailError) {
      setError(emailError);
      return;
    }
    setLoading(true);
    try {
      const token = await login(email.trim().toLowerCase(), password);
      if (token.force_password_change) {
        onForceChange(token.access_token);
        return;
      }
      if (token.mfa_required) {
        onMfa(token.access_token);
        return;
      }
      storeToken(token.access_token);
      onSuccess();
    } catch (err: any) {
      const status = err?.response?.status;
      const detail = err?.response?.data?.detail;
      if (status === 423) {
        setError(
          detail ||
            "Cuenta bloqueada por demasiados intentos fallidos. Intentá de nuevo en 15 minutos.",
        );
      } else {
        setError("Email o contraseña incorrectos");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-[var(--color-surface)] border border-[var(--border-color)] rounded-lg shadow-gnome p-6 flex flex-col gap-4">
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-[var(--text-primary)]" htmlFor="email">
            Correo electrónico
          </label>
          <input
            id="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="tu@email.com"
            required
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "login-error" : undefined}
            className="input"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-[var(--text-primary)]" htmlFor="password">
            Contraseña
          </label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            required
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "login-error" : undefined}
            className="input"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onForgotPassword}
            className="text-xs text-[var(--color-primary-strong)] hover:underline"
          >
            ¿Olvidaste tu contraseña?
          </button>
        </div>

        {error && (
          <div id="login-error" role="alert" className="alert-error">
            {error}
          </div>
        )}
        {authRedirectError && (
          <div role="alert" className="alert-error">
            {authRedirectError}
          </div>
        )}

        <button type="submit" disabled={loading} className="gnome-btn-primary w-full mt-1">
          {loading ? "Ingresando..." : "Ingresar"}
        </button>
      </form>

      <div className="flex items-center gap-3 my-4">
        <div className="flex-1 h-px bg-[var(--border-color)]"></div>
        <span className="text-xs text-[var(--text-tertiary)]">o</span>
        <div className="flex-1 h-px bg-[var(--border-color)]"></div>
      </div>

      <button
        type="button"
        onClick={handleGoogleLogin}
        className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl border-2 border-[var(--border-color)] text-[var(--text-primary)] font-semibold hover:bg-[var(--color-base-alt)] transition"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <path
            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.07z"
            fill="#4285F4"
          />
          <path
            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.78 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            fill="#34A853"
          />
          <path
            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
            fill="#FBBC05"
          />
          <path
            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            fill="#EA4335"
          />
        </svg>
        Continuar con Google
      </button>

      <div className="flex items-center gap-3 my-4">
        <div className="flex-1 h-px bg-[var(--border-color)]"></div>
        <span className="text-xs text-[var(--text-tertiary)]">o</span>
        <div className="flex-1 h-px bg-[var(--border-color)]"></div>
      </div>

      {/* Telegram OIDC Login */}
      <button
        type="button"
        onClick={handleTelegramOidc}
        className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl border-2 border-[var(--border-color)] text-[var(--text-primary)] font-semibold hover:bg-[var(--color-base-alt)] transition"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <path
            d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .38z"
            fill="currentColor"
          />
        </svg>
        Continuar con Telegram
      </button>

      <p className="text-center text-sm text-[var(--text-tertiary)]">
        ¿No tenés cuenta?{" "}
        <button
          type="button"
          onClick={onRegister}
          className="text-[var(--color-primary-strong)] hover:underline font-medium"
        >
          Registrarse
        </button>
      </p>
    </div>
  );
}

function ForgotPasswordForm({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const emailError = validateEmail(email);
    if (emailError) {
      setError(emailError);
      return;
    }
    setLoading(true);
    try {
      await forgotPassword(email.trim().toLowerCase());
      setSent(true);
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "Error al enviar el email. Intentá de nuevo.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-[var(--color-surface)] border border-[var(--border-color)] rounded-lg shadow-gnome p-6 flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition flex items-center gap-1"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
            <path
              d="M10 12L6 8l4-4"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          Volver
        </button>
      </div>

      {sent ? (
        <div className="text-center py-4">
          <div className="w-12 h-12 rounded-full bg-[var(--green-5,#26a269)]/10 flex items-center justify-center mx-auto mb-3">
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              className="text-[var(--green-5,#26a269)]"
            >
              <path
                d="M5 13l4 4L19 7"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-2">Email enviado</h2>
          <p className="text-sm text-[var(--text-secondary)] mb-4">
            Si el email <strong>{email}</strong> está registrado, recibirás un enlace para
            restablecer tu contraseña.
          </p>
          <button type="button" onClick={onBack} className="gnome-btn-primary w-full">
            Volver al inicio de sesión
          </button>
        </div>
      ) : (
        <>
          <div>
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">
              Restablecer contraseña
            </h2>
            <p className="text-sm text-[var(--text-secondary)] mt-1">
              Ingresá tu email y te enviaremos un enlace para crear una nueva contraseña.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <label
                className="text-sm font-medium text-[var(--text-primary)]"
                htmlFor="forgot-email"
              >
                Correo electrónico
              </label>
              <input
                id="forgot-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@email.com"
                required
                className="input"
              />
            </div>

            {error && (
              <div role="alert" className="alert-error">
                {error}
              </div>
            )}

            <button type="submit" disabled={loading} className="gnome-btn-primary w-full mt-1">
              {loading ? "Enviando..." : "Enviar enlace"}
            </button>
          </form>
        </>
      )}
    </div>
  );
}

function RegisterForm({ onLogin, onSuccess }: { onLogin: () => void; onSuccess: () => void }) {
  const [nombre, setNombre] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const emailError = validateEmail(email);
    if (emailError) {
      setError(emailError);
      return;
    }
    if (password !== confirm) {
      setError("Las contraseñas no coinciden");
      return;
    }
    if (password.length < 8) {
      setError("La contraseña debe tener al menos 8 caracteres");
      return;
    }
    if (!/[A-Z]/.test(password)) {
      setError("La contraseña debe contener al menos una mayúscula");
      return;
    }
    if (!/[a-z]/.test(password)) {
      setError("La contraseña debe contener al menos una minúscula");
      return;
    }
    if (!/[0-9]/.test(password)) {
      setError("La contraseña debe contener al menos un número");
      return;
    }
    if (!SPECIAL_CHARS.test(password)) {
      setError("La contraseña debe contener al menos un carácter especial (!@#$%^&*...)");
      return;
    }
    setLoading(true);
    try {
      const token = await register(nombre.trim(), email.trim().toLowerCase(), password);
      storeToken(token.access_token);
      onSuccess();
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "Error al registrar. Intentá de nuevo.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-[var(--color-surface)] border border-[var(--border-color)] rounded-lg shadow-gnome p-6 flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onLogin}
          className="text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition flex items-center gap-1"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
            <path
              d="M10 12L6 8l4-4"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          Volver
        </button>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">Crear cuenta</h2>

        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-[var(--text-primary)]" htmlFor="nombre">
            Nombre completo
          </label>
          <input
            id="nombre"
            type="text"
            autoComplete="name"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="Juan Pérez"
            required
            className="input"
          />
          <span className="text-xs text-[var(--text-tertiary)]">
            Tu nombre tal como aparece en la tarjeta
          </span>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-[var(--text-primary)]" htmlFor="reg-email">
            Correo electrónico
          </label>
          <input
            id="reg-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="tu@email.com"
            required
            className="input"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-[var(--text-primary)]" htmlFor="reg-password">
            Contraseña
          </label>
          <input
            id="reg-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            required
            className="input"
          />
          <span className="text-xs text-[var(--text-tertiary)]">
            Mín. 8 caracteres, 1 mayúscula, 1 minúscula, 1 número, 1 especial (!@#$%^&*...)
          </span>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-[var(--text-primary)]" htmlFor="reg-confirm">
            Confirmar contraseña
          </label>
          <input
            id="reg-confirm"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="••••••••"
            required
            className="input"
          />
        </div>

        {error && (
          <div role="alert" className="alert-error">
            {error}
          </div>
        )}

        <button type="submit" disabled={loading} className="gnome-btn-primary w-full mt-1">
          {loading ? "Registrando..." : "Crear cuenta"}
        </button>
      </form>

      <p className="text-center text-sm text-[var(--text-tertiary)]">
        ¿Ya tenés cuenta?{" "}
        <button
          type="button"
          onClick={onLogin}
          className="text-[var(--color-primary-strong)] hover:underline font-medium"
        >
          Iniciar sesión
        </button>
      </p>
    </div>
  );
}

function ForceChangeForm({
  token,
  onSuccess,
  onBack,
}: {
  token: string;
  onSuccess: () => void;
  onBack: () => void;
}) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("Las contraseñas no coinciden");
      return;
    }
    if (password.length < 8) {
      setError("La contraseña debe tener al menos 8 caracteres");
      return;
    }
    if (!/[A-Z]/.test(password)) {
      setError("La contraseña debe contener al menos una mayúscula");
      return;
    }
    if (!/[a-z]/.test(password)) {
      setError("La contraseña debe contener al menos una minúscula");
      return;
    }
    if (!/[0-9]/.test(password)) {
      setError("La contraseña debe contener al menos un número");
      return;
    }
    if (!SPECIAL_CHARS.test(password)) {
      setError("La contraseña debe contener al menos un carácter especial (!@#$%^&*...)");
      return;
    }
    setLoading(true);
    try {
      const result = await forceChangePassword(token, password);
      storeToken(result.access_token);
      onSuccess();
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setError(
        typeof detail === "string" ? detail : "Error al cambiar contraseña. Intentá de nuevo.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-[var(--color-surface)] border border-[var(--border-color)] rounded-lg shadow-gnome p-6 flex flex-col gap-4">
      <div>
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">
          Cambio de contraseña obligatorio
        </h2>
        <p className="text-sm text-[var(--text-secondary)] mt-1">
          Por seguridad, debés crear una nueva contraseña que cumpla con los requisitos de seguridad
          actualizados.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-[var(--text-primary)]" htmlFor="force-new-pw">
            Nueva contraseña
          </label>
          <input
            id="force-new-pw"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            required
            className="input"
          />
          <span className="text-xs text-[var(--text-tertiary)]">
            Mín. 8 caracteres, 1 mayúscula, 1 minúscula, 1 número, 1 especial (!@#$%^&*...)
          </span>
        </div>

        <div className="flex flex-col gap-1">
          <label
            className="text-sm font-medium text-[var(--text-primary)]"
            htmlFor="force-confirm-pw"
          >
            Confirmar contraseña
          </label>
          <input
            id="force-confirm-pw"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="••••••••"
            required
            className="input"
          />
        </div>

        {error && (
          <div role="alert" className="alert-error">
            {error}
          </div>
        )}

        <button type="submit" disabled={loading} className="gnome-btn-primary w-full mt-1">
          {loading ? "Guardando..." : "Guardar nueva contraseña"}
        </button>
      </form>

      <p className="text-center text-sm text-[var(--text-tertiary)]">
        <button
          type="button"
          onClick={onBack}
          className="text-[var(--color-primary-strong)] hover:underline font-medium"
        >
          Volver al inicio de sesión
        </button>
      </p>
    </div>
  );
}

function MfaForm({
  token,
  onSuccess,
  onForceChange,
  onBack,
}: {
  token: string;
  onSuccess: () => void;
  onForceChange: (token: string) => void;
  onBack: () => void;
}) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const result = await loginMfa(token, code);
      if (result.force_password_change) {
        onForceChange(result.access_token);
        return;
      }
      storeToken(result.access_token);
      onSuccess();
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "Código MFA incorrecto");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-[var(--color-surface)] border border-[var(--border-color)] rounded-lg shadow-gnome p-6 flex flex-col gap-4">
      <div>
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">
          Verificación de seguridad
        </h2>
        <p className="text-sm text-[var(--text-secondary)] mt-1">
          Ingresá el código de 6 dígitos de tu aplicación de autenticación (Google Authenticator,
          Authy, etc.).
        </p>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-[var(--text-primary)]" htmlFor="mfa-code">
            Código de verificación
          </label>
          <input
            id="mfa-code"
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            placeholder="000000"
            required
            className="input font-mono text-center text-lg tracking-widest"
            autoFocus
          />
        </div>

        {error && (
          <div role="alert" className="alert-error">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading || code.length !== 6}
          className="gnome-btn-primary w-full mt-1"
        >
          {loading ? "Verificando..." : "Verificar"}
        </button>
      </form>

      <p className="text-center text-sm text-[var(--text-tertiary)]">
        <button
          type="button"
          onClick={onBack}
          className="text-[var(--color-primary-strong)] hover:underline font-medium"
        >
          Volver al inicio de sesión
        </button>
      </p>
    </div>
  );
}
