"""Auth router package.

Routes are grouped by mechanism: session lifecycle, registration/password
reset, OAuth, and Telegram auth/linking. Public names that used to live in the
single ``app.routers.auth`` module are re-exported here, and mutable
collaborators are resolved through :mod:`app.routers.auth.runtime` so tests
can keep monkeypatching ``app.routers.auth.<name>``.
"""

from fastapi import APIRouter

from app.services.auth import (
    ACCESS_TOKEN_EXPIRE_MINUTES,
    REFRESH_TOKEN_EXPIRE_DAYS,
    RefreshTokenError,
    create_access_token,
    create_refresh_token,
    exchange_google_code,
    get_current_user,
    get_password_hash,
    revoke_all_refresh_tokens,
    revoke_refresh_token,
    rotate_refresh_token,
    verify_password,
    verify_telegram_login_widget,
    verify_telegram_webapp,
)
from app.services.email import send_password_reset_email, send_verification_email
from app.services.encryption import compute_hmac
from app.services.mfa import verify_totp
from app.services.oidc_state import (
    OidcStateUnavailableError,
    consume_login_code,
    consume_state,
    create_login_code,
    create_state,
)
from app.services.rate_limit import (
    check_rate_limit,
    is_account_locked,
    record_failed_login,
    reset_failed_logins,
)

from . import oauth, registration, session, telegram_auth
from .oauth import oauth_callback
from .registration import (
    RESET_TOKEN_EXPIRY_MINUTES,
    forgot_password,
    register,
    resend_verification,
    reset_password,
    verify_email,
)
from .session import (
    WhatsNewDismissRequest,
    change_password,
    delete_my_account,
    dismiss_whats_new,
    force_change_password,
    login,
    login_mfa,
    logout,
    logout_all,
    mark_onboarding_completed,
    me,
    refresh_token,
)
from .shared import (
    AUTH_COOKIE_MAX_AGE,
    AUTH_COOKIE_NAME,
    REFRESH_COOKIE_MAX_AGE,
    REFRESH_COOKIE_NAME,
    _clear_auth_cookie,
    _clear_refresh_cookie,
    _get_client_ip,
    _issue_session,
    _log_audit,
    _record_login,
    _set_auth_cookie,
    _set_refresh_cookie,
    logger,
)
from .telegram_auth import (
    TelegramDeepLinkResponse,
    TelegramKeyResponse,
    TelegramStatusResponse,
    _generate_telegram_key,
    get_telegram_deep_link,
    get_telegram_key,
    get_telegram_status,
    regenerate_telegram_key,
    telegram_oidc_callback,
    telegram_oidc_exchange,
    telegram_oidc_link,
    telegram_oidc_login,
    telegram_oidc_state,
    telegram_webapp_link,
    telegram_webapp_login,
    telegram_widget_login,
)

__all__ = [
    "ACCESS_TOKEN_EXPIRE_MINUTES",
    "AUTH_COOKIE_MAX_AGE",
    "AUTH_COOKIE_NAME",
    "REFRESH_COOKIE_MAX_AGE",
    "REFRESH_COOKIE_NAME",
    "REFRESH_TOKEN_EXPIRE_DAYS",
    "RESET_TOKEN_EXPIRY_MINUTES",
    "OidcStateUnavailableError",
    "RefreshTokenError",
    "TelegramDeepLinkResponse",
    "TelegramKeyResponse",
    "TelegramStatusResponse",
    "WhatsNewDismissRequest",
    "_clear_auth_cookie",
    "_clear_refresh_cookie",
    "_generate_telegram_key",
    "_get_client_ip",
    "_issue_session",
    "_log_audit",
    "_record_login",
    "_set_auth_cookie",
    "_set_refresh_cookie",
    "change_password",
    "check_rate_limit",
    "compute_hmac",
    "consume_login_code",
    "consume_state",
    "create_access_token",
    "create_login_code",
    "create_refresh_token",
    "create_state",
    "delete_my_account",
    "dismiss_whats_new",
    "exchange_google_code",
    "force_change_password",
    "forgot_password",
    "get_current_user",
    "get_password_hash",
    "get_telegram_deep_link",
    "get_telegram_key",
    "get_telegram_status",
    "is_account_locked",
    "logger",
    "login",
    "login_mfa",
    "logout",
    "logout_all",
    "mark_onboarding_completed",
    "me",
    "oauth",
    "oauth_callback",
    "record_failed_login",
    "refresh_token",
    "register",
    "registration",
    "regenerate_telegram_key",
    "reset_failed_logins",
    "reset_password",
    "resend_verification",
    "revoke_all_refresh_tokens",
    "revoke_refresh_token",
    "rotate_refresh_token",
    "router",
    "send_password_reset_email",
    "send_verification_email",
    "session",
    "telegram_auth",
    "telegram_oidc_callback",
    "telegram_oidc_exchange",
    "telegram_oidc_link",
    "telegram_oidc_login",
    "telegram_oidc_state",
    "telegram_webapp_link",
    "telegram_webapp_login",
    "telegram_widget_login",
    "verify_email",
    "verify_password",
    "verify_telegram_login_widget",
    "verify_telegram_webapp",
    "verify_totp",
]

router = APIRouter(prefix="/auth", tags=["auth"])
router.include_router(session.router)
router.include_router(registration.router)
router.include_router(oauth.router)
router.include_router(telegram_auth.router)
