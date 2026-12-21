"""Telegram authentication, linking, and product key endpoints."""

import os
import secrets
import string
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.metrics import LOGIN_ATTEMPTS
from app.models import User
from app.schemas import (
    TelegramLoginWidgetRequest,
    TelegramOidcExchangeRequest,
    TelegramOidcLinkRequest,
    TelegramOidcRequest,
    TelegramOidcStateResponse,
    TelegramWebAppRequest,
    Token,
)
from app.services.auth import get_current_user
from app.services.encryption import compute_hmac
from app.services.oidc_state import OidcStateUnavailableError

from .runtime import (
    check_rate_limit,
    consume_login_code,
    consume_state,
    create_login_code,
    create_state,
    verify_telegram_login_widget,
    verify_telegram_webapp,
)
from .runtime import (
    get_client_ip as _get_client_ip,
)
from .runtime import (
    issue_session as _issue_session,
)
from .runtime import (
    log_audit as _log_audit,
)
from .runtime import (
    record_login as _record_login,
)
from .shared import logger

router = APIRouter()


@router.post(
    "/telegram/webapp",
    response_model=Token,
    summary="Login via Telegram Mini App initData",
    description="Validates Telegram WebApp initData HMAC and returns a JWT for a previously linked user.",
)
def telegram_webapp_login(
    body: TelegramWebAppRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    client_ip = _get_client_ip(request)
    allowed, retry_after = check_rate_limit(client_ip, "login")
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Demasiados intentos. Intentá de nuevo en {retry_after} segundos",
            headers={"Retry-After": str(retry_after)},
        )

    tg_user = verify_telegram_webapp(body.init_data)
    if not tg_user:
        raise HTTPException(status_code=401, detail="Datos de Telegram inválidos o expirados")

    tg_id = tg_user.get("id")
    if not tg_id:
        raise HTTPException(status_code=400, detail="Falta ID de usuario de Telegram")

    chat_hash = compute_hmac(str(tg_id))
    user = db.query(User).filter(User.telegram_chat_hash == chat_hash).first()
    if not user:
        # Diagnostic: log the user ID and hash for debugging
        linked_users = db.query(User).filter(User.telegram_chat_hash.isnot(None)).count()
        logger.warning(
            "Telegram WebApp login: user not found. tg_id=%s (type=%s), hash_prefix=%s, linked_users_in_db=%s",
            tg_id,
            type(tg_id).__name__,
            chat_hash[:16],
            linked_users,
        )
        raise HTTPException(
            status_code=404,
            detail="Tu cuenta de Telegram no está vinculada. Vinculala desde Configuración → Telegram Bot.",
        )

    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Usuario inactivo")
    if user.is_blocked:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cuenta bloqueada")

    _log_audit(db, user.id, "telegram_webapp_login", request)
    _record_login(db, user)
    LOGIN_ATTEMPTS.labels(method="telegram", status="success").inc()
    token = _issue_session(response, db, user, request)
    return Token(access_token=token, token_type="bearer")


@router.post(
    "/telegram/link-webapp",
    summary="Link Telegram account via MiniApp initData",
    description="Links the authenticated user's Telegram account using initData from the MiniApp context.",
)
def telegram_webapp_link(
    body: TelegramWebAppRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tg_user = verify_telegram_webapp(body.init_data)
    if not tg_user:
        raise HTTPException(status_code=401, detail="Datos de Telegram inválidos o expirados")

    tg_id = tg_user.get("id")
    if not tg_id:
        raise HTTPException(status_code=400, detail="Falta ID de usuario de Telegram")

    chat_hash = compute_hmac(str(tg_id))

    # Check if already linked to another user
    existing = db.query(User).filter(User.telegram_chat_hash == chat_hash).first()
    if existing and existing.id != current_user.id:
        raise HTTPException(
            status_code=409,
            detail="Esta cuenta de Telegram ya está vinculada a otro usuario.",
        )

    # Link
    current_user.telegram_chat_hash = chat_hash
    db.commit()
    db.refresh(current_user)

    _log_audit(db, current_user.id, "telegram_webapp_link", request)
    return {"status": "linked", "telegram_id": str(tg_id)}


@router.post(
    "/telegram/login-widget",
    response_model=Token,
    summary="Login via Telegram Login Widget",
    description="Validates Telegram Login Widget callback data and returns a JWT for a previously linked user.",
)
def telegram_widget_login(
    body: TelegramLoginWidgetRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    client_ip = _get_client_ip(request)
    allowed, retry_after = check_rate_limit(client_ip, "login")
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Demasiados intentos. Intentá de nuevo en {retry_after} segundos",
            headers={"Retry-After": str(retry_after)},
        )

    widget_data = body.model_dump()
    tg_user = verify_telegram_login_widget(widget_data)
    if not tg_user:
        raise HTTPException(status_code=401, detail="Datos de Telegram inválidos o expirados")

    tg_id = tg_user.get("id")
    if not tg_id:
        raise HTTPException(status_code=400, detail="Falta ID de usuario de Telegram")

    chat_hash = compute_hmac(str(tg_id))
    user = db.query(User).filter(User.telegram_chat_hash == chat_hash).first()
    if not user:
        raise HTTPException(
            status_code=404,
            detail="Tu cuenta de Telegram no está vinculada. Vinculala desde Configuración → Telegram Bot.",
        )

    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Usuario inactivo")
    if user.is_blocked:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cuenta bloqueada")

    _log_audit(db, user.id, "telegram_widget_login", request)
    LOGIN_ATTEMPTS.labels(method="telegram_widget", status="success").inc()
    token = _issue_session(response, db, user, request)
    return Token(access_token=token, token_type="bearer")


@router.post(
    "/telegram/oidc",
    response_model=Token,
    summary="Login via Telegram OpenID Connect",
    description="Exchanges an OIDC authorization code for a Telegram id_token, verifies it, and returns a JWT.",
)
async def telegram_oidc_login(
    body: TelegramOidcRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    client_ip = _get_client_ip(request)
    allowed, retry_after = check_rate_limit(client_ip, "login")
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Demasiados intentos. Intentá de nuevo en {retry_after} segundos",
            headers={"Retry-After": str(retry_after)},
        )

    from app.services.telegram_oidc import exchange_code, verify_id_token

    # Exchange code for tokens
    token_data = await exchange_code(body.code, body.redirect_uri)
    if not token_data or not token_data.get("id_token"):
        raise HTTPException(status_code=401, detail="Error al intercambiar código con Telegram")

    # Verify id_token
    claims = await verify_id_token(token_data["id_token"])
    if not claims:
        raise HTTPException(status_code=401, detail="Token de Telegram inválido o expirado")

    # Telegram OIDC: 'sub' is the OIDC identifier, 'id' is the actual Telegram user ID
    tg_id = claims.get("id") or claims.get("sub")
    if not tg_id:
        raise HTTPException(status_code=400, detail="Falta ID de usuario de Telegram")

    # Find linked user
    chat_hash = compute_hmac(str(tg_id))
    user = db.query(User).filter(User.telegram_chat_hash == chat_hash).first()
    if not user:
        raise HTTPException(
            status_code=404,
            detail="Tu cuenta de Telegram no está vinculada. Vinculala desde Configuración → Telegram Bot.",
        )

    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Usuario inactivo")
    if user.is_blocked:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cuenta bloqueada")

    _log_audit(db, user.id, "telegram_oidc_login", request)
    _record_login(db, user)
    LOGIN_ATTEMPTS.labels(method="telegram_oidc", status="success").inc()
    token = _issue_session(response, db, user, request)
    return Token(access_token=token, token_type="bearer")


@router.get(
    "/telegram/state",
    response_model=TelegramOidcStateResponse,
    summary="Create a one-time state for the Telegram OIDC redirect",
    description="Returns a short-lived state that the client sends to Telegram and the callback validates. Requires Redis; fails closed if unavailable.",
)
def telegram_oidc_state(request: Request):
    client_ip = _get_client_ip(request)
    allowed, retry_after = check_rate_limit(client_ip, "login")
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Demasiados intentos. Intentá de nuevo en {retry_after} segundos",
            headers={"Retry-After": str(retry_after)},
        )
    try:
        state = create_state()
    except OidcStateUnavailableError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="No se pudo iniciar el flujo de Telegram. Intentá de nuevo.",
        )
    return TelegramOidcStateResponse(state=state)


@router.post(
    "/telegram/exchange",
    response_model=Token,
    summary="Exchange a one-time Telegram login code for an access token",
    description="Consumes a one-time code issued by the Telegram OIDC callback and returns the access token. The code can be used only once.",
)
def telegram_oidc_exchange(
    body: TelegramOidcExchangeRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    client_ip = _get_client_ip(request)
    allowed, retry_after = check_rate_limit(client_ip, "login")
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Demasiados intentos. Intentá de nuevo en {retry_after} segundos",
            headers={"Retry-After": str(retry_after)},
        )

    user_id = consume_login_code(body.code)
    if user_id is None:
        raise HTTPException(status_code=401, detail="Código de autenticación inválido o expirado")

    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Usuario inactivo")
    if user.is_blocked:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cuenta bloqueada")

    _log_audit(db, user.id, "telegram_oidc_login", request)
    _record_login(db, user)
    LOGIN_ATTEMPTS.labels(method="telegram_oidc", status="success").inc()
    # Same session shape as every other full login: access JWT plus the
    # rotating refresh cookie, so the Telegram flow also survives the 60-min
    # access window instead of logging the user out on every device.
    token = _issue_session(response, db, user, request)
    return Token(access_token=token, token_type="bearer")


@router.get(
    "/telegram/callback",
    summary="Telegram OIDC callback",
    description="Handles the redirect from Telegram's OIDC authorization endpoint. Exchanges code for token and redirects to frontend.",
)
async def telegram_oidc_callback(
    code: str = "",
    state: str = "",
    request: Request = None,
    db: Session = Depends(get_db),
):
    if not code:
        raise HTTPException(status_code=400, detail="Missing authorization code")

    frontend_url = os.getenv("FRONTEND_URL", "https://platform.oikonomia.ar")
    # redirect_uri must match what was sent in the authorization request (API path)
    base_url = os.getenv("BASE_URL", frontend_url)
    oidc_redirect_uri = f"{base_url}/api/auth/telegram/callback"
    # After processing, redirect user to the frontend callback page
    frontend_callback = f"{frontend_url}/auth/telegram/callback"
    from fastapi.responses import RedirectResponse

    from app.services.telegram_oidc import exchange_code, verify_id_token

    # Validate the state before exchanging the code. The state is consumed
    # atomically so a replay cannot complete a second login.
    if not consume_state(state):
        return RedirectResponse(url=f"{frontend_callback}?error=telegram_state_invalid")

    # Exchange code for tokens — must use same redirect_uri as authorization request
    token_data = await exchange_code(code, oidc_redirect_uri)
    if not token_data or not token_data.get("id_token"):
        logger.warning("Telegram OIDC token exchange failed: %s", token_data)
        return RedirectResponse(url=f"{frontend_callback}?error=telegram_oidc_failed")

    # Verify id_token
    claims = await verify_id_token(token_data["id_token"])
    if not claims:
        return RedirectResponse(url=f"{frontend_callback}?error=telegram_token_invalid")

    # Telegram OIDC: 'sub' is the OIDC identifier, 'id' is the actual Telegram user ID
    # The bot stores chat_id = effective_chat.id, which is the same as the 'id' claim
    tg_id = claims.get("id") or claims.get("sub")
    if not tg_id:
        return RedirectResponse(url=f"{frontend_callback}?error=telegram_no_id")

    # Find linked user
    chat_hash = compute_hmac(str(tg_id))
    user = db.query(User).filter(User.telegram_chat_hash == chat_hash).first()
    if not user:
        # Diagnostic: log the identifier and hash for debugging
        linked_users = db.query(User).filter(User.telegram_chat_hash.isnot(None)).count()
        logger.warning(
            "Telegram OIDC: user not found. id=%s, sub=%s, hash_prefix=%s, linked_users_in_db=%s",
            claims.get("id"),
            claims.get("sub"),
            chat_hash[:16],
            linked_users,
        )
        # Telegram not linked — redirect with tg_id so frontend can offer linking
        return RedirectResponse(url=f"{frontend_callback}?error=telegram_not_linked&tg_id={tg_id}")

    if not user.is_active or user.is_blocked:
        return RedirectResponse(url=f"{frontend_callback}?error=telegram_account_issue")

    _log_audit(db, user.id, "telegram_oidc_callback", request)

    try:
        login_code = create_login_code(user.id)
    except OidcStateUnavailableError:
        return RedirectResponse(url=f"{frontend_callback}?error=telegram_state_unavailable")

    # Never put the access token in the URL: the frontend exchanges this
    # short-lived, single-use code for the token via POST. The state was
    # already validated and consumed above, so it is not reflected back.
    return RedirectResponse(url=f"{frontend_callback}?code={login_code}")


@router.post(
    "/telegram/link",
    summary="Link Telegram account via OIDC",
    description="Links the authenticated user's Telegram account using an OIDC authorization code.",
)
async def telegram_oidc_link(
    body: TelegramOidcLinkRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.services.telegram_oidc import exchange_code, verify_id_token

    # Exchange code for tokens
    token_data = await exchange_code(body.code, body.redirect_uri)
    if not token_data or not token_data.get("id_token"):
        raise HTTPException(status_code=401, detail="Error al intercambiar código con Telegram")

    # Verify id_token
    claims = await verify_id_token(token_data["id_token"])
    if not claims:
        raise HTTPException(status_code=401, detail="Token de Telegram inválido o expirado")

    # Telegram OIDC: 'sub' is the OIDC identifier, 'id' is the actual Telegram user ID
    tg_id = claims.get("id") or claims.get("sub")
    if not tg_id:
        raise HTTPException(status_code=400, detail="Falta ID de usuario de Telegram")

    # Check if already linked to another user
    chat_hash = compute_hmac(str(tg_id))
    existing = db.query(User).filter(User.telegram_chat_hash == chat_hash).first()
    if existing and existing.id != current_user.id:
        raise HTTPException(
            status_code=409,
            detail="Esta cuenta de Telegram ya está vinculada a otro usuario.",
        )

    # Link
    current_user.telegram_chat_hash = chat_hash
    db.commit()
    db.refresh(current_user)

    _log_audit(db, current_user.id, "telegram_oidc_link", request)
    return {"status": "linked", "telegram_id": tg_id}


class TelegramKeyResponse(BaseModel):
    telegram_key: str


class TelegramStatusResponse(BaseModel):
    connected: bool


def _generate_telegram_key() -> tuple[str, datetime]:
    """Generate a 12-char linking key with 2-minute expiration."""
    alphabet = string.ascii_letters + string.digits
    key = "".join(secrets.choice(alphabet) for _ in range(12))
    expires = datetime.utcnow() + timedelta(minutes=2)
    return key, expires


@router.get(
    "/me/telegram-key",
    response_model=TelegramKeyResponse,
    summary="Get Telegram linking key",
    description="Returns the current user's Telegram linking key, generating one if it does not exist.",
)
def get_telegram_key(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not current_user.telegram_key:
        key, expires = _generate_telegram_key()
        current_user.telegram_key = key
        current_user.telegram_key_expires = expires
        db.commit()
        db.refresh(current_user)
    return TelegramKeyResponse(telegram_key=current_user.telegram_key)


@router.post(
    "/me/telegram-key/regenerate",
    response_model=TelegramKeyResponse,
    summary="Regenerate Telegram linking key",
    description="Generates a new Telegram linking key and disconnects any existing Telegram session.",
)
def regenerate_telegram_key(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Notify the bot before clearing the session
    if current_user.telegram_chat_id and current_user.telegram_chat_id != "[encrypted]":
        from app.telegram_bot import send_disconnect_notification

        send_disconnect_notification(current_user.telegram_chat_id)

    key, expires = _generate_telegram_key()
    current_user.telegram_key = key
    current_user.telegram_key_expires = expires
    current_user.telegram_chat_id = None
    current_user.telegram_chat_hash = None
    db.commit()
    db.refresh(current_user)
    return TelegramKeyResponse(telegram_key=current_user.telegram_key)


@router.get(
    "/me/telegram-status",
    response_model=TelegramStatusResponse,
    summary="Check Telegram connection status",
    description="Returns whether the current user has an active Telegram bot connection.",
)
def get_telegram_status(
    current_user: User = Depends(get_current_user),
):
    return TelegramStatusResponse(connected=bool(current_user.telegram_chat_id))


class TelegramDeepLinkResponse(BaseModel):
    deep_link: str
    telegram_key: str
    expires_in_seconds: int


@router.get(
    "/me/telegram-deep-link",
    response_model=TelegramDeepLinkResponse,
    summary="Get Telegram deep link for auto-linking",
    description="Returns a t.me deep link that opens the bot with the linking code pre-filled. Code expires in 2 minutes.",
)
def get_telegram_deep_link(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    bot_username = os.getenv("TELEGRAM_BOT_USERNAME", "NikoFin_bot")

    # Generate fresh key with expiration
    key, expires = _generate_telegram_key()
    current_user.telegram_key = key
    current_user.telegram_key_expires = expires
    db.commit()
    db.refresh(current_user)

    deep_link = f"https://t.me/{bot_username}?start={key}"
    expires_in = int((expires - datetime.utcnow()).total_seconds())

    return TelegramDeepLinkResponse(
        deep_link=deep_link,
        telegram_key=key,
        expires_in_seconds=max(expires_in, 0),
    )
