"""Shared helpers and cookie configuration for the auth router package."""

import logging
import os
from datetime import datetime

from fastapi import Request
from sqlalchemy.orm import Session

from app.models import AuditLog, User
from app.services.auth import (
    ACCESS_TOKEN_EXPIRE_MINUTES,
    REFRESH_TOKEN_EXPIRE_DAYS,
    create_access_token,
    create_refresh_token,
)

from . import runtime

logger = logging.getLogger("app.routers.auth")

# ── Cookie configuration ─────────────────────────────────────

AUTH_COOKIE_NAME = "oikonomia_auth"
AUTH_COOKIE_MAX_AGE = ACCESS_TOKEN_EXPIRE_MINUTES * 60
REFRESH_COOKIE_NAME = "oikonomia_refresh"
REFRESH_COOKIE_MAX_AGE = REFRESH_TOKEN_EXPIRE_DAYS * 24 * 3600


def _set_auth_cookie(response, token: str) -> None:
    """Set HTTP-only auth cookie alongside the JSON response.

    The cookie is sent automatically by the browser when redirecting
    to the same domain (e.g., Grafana OAuth flow).
    """
    response.set_cookie(
        key=AUTH_COOKIE_NAME,
        value=token,
        max_age=AUTH_COOKIE_MAX_AGE,
        httponly=True,
        secure=True,
        samesite="lax",
        path="/",
    )


def _set_refresh_cookie(response, token: str) -> None:
    """Long-lived, single-purpose refresh token; JavaScript cannot read it."""
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=token,
        max_age=REFRESH_COOKIE_MAX_AGE,
        httponly=True,
        secure=True,
        samesite="lax",
        path="/",
    )


def _clear_auth_cookie(response) -> None:
    """Clear the auth cookie (logout)."""
    response.delete_cookie(
        key=AUTH_COOKIE_NAME,
        path="/",
        httponly=True,
        secure=True,
        samesite="lax",
    )


def _clear_refresh_cookie(response) -> None:
    response.delete_cookie(
        key=REFRESH_COOKIE_NAME,
        path="/",
        httponly=True,
        secure=True,
        samesite="lax",
    )


def _issue_session(response, db: Session, user: User, request: Request) -> str:
    """Start a full session: access JWT plus a rotating refresh token.

    Applies the access token, not the 5-minute partial tokens used before MFA
    or a forced password change.
    """
    token = create_access_token(user.id, token_version=user.token_version)
    refresh = create_refresh_token(
        db,
        user.id,
        user_agent=request.headers.get("User-Agent", ""),
        ip_address=runtime.get_client_ip(request),
    )
    _set_auth_cookie(response, token)
    _set_refresh_cookie(response, refresh)
    return token


def _get_client_ip(request: Request) -> str:
    """Return the client IP without trusting a user-supplied X-Forwarded-For.

    nginx appends the real peer to any incoming header, so the *last* hop is
    the one we can trust. Only trust the header when the immediate peer is a
    private/loopback address (the reverse proxy); a direct public client could
    otherwise spoof the whole chain.
    """
    import ipaddress

    peer = request.client.host if request.client else "unknown"
    forwarded = request.headers.get("X-Forwarded-For")
    if not forwarded:
        return peer

    trusted = {ip.strip() for ip in os.getenv("TRUSTED_PROXIES", "").split(",") if ip.strip()}
    try:
        peer_ip = ipaddress.ip_address(peer)
        is_proxy = peer in trusted or peer_ip.is_private or peer_ip.is_loopback
    except ValueError:
        is_proxy = peer in trusted

    if not is_proxy:
        return peer
    return forwarded.split(",")[-1].strip() or peer


def _log_audit(
    db: Session,
    user_id: int | None,
    action: str,
    request: Request,
    details: str | None = None,
):
    log = AuditLog(
        user_id=user_id,
        action=action,
        ip_address=runtime.get_client_ip(request),
        user_agent=request.headers.get("User-Agent", "")[:500],
        details=details,
    )
    db.add(log)
    db.commit()


def _record_login(db: Session, user: User):
    """Update user's last_login timestamp."""
    from datetime import UTC

    user.last_login = datetime.now(UTC)
    db.commit()
