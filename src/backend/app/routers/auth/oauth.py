"""Google OAuth callback endpoint."""

import os

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.metrics import LOGIN_ATTEMPTS
from app.models import User
from app.schemas import OAuthRequest, Token
from app.services.auth import create_access_token
from app.services.encryption import compute_hmac

from .runtime import (
    exchange_google_code,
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

router = APIRouter()


@router.post(
    "/oauth/callback",
    response_model=Token,
    summary="Handle OAuth authorization code callback",
    description="Exchanges a Google authorization code for user data, then authenticates or creates the user account.",
)
async def oauth_callback(
    body: OAuthRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    if body.provider != "google":
        raise HTTPException(status_code=400, detail="Proveedor no soportado")
    if not body.code:
        raise HTTPException(status_code=400, detail="Falta código de autorización")

    redirect_uri = f"{os.getenv('FRONTEND_URL', 'http://localhost:5173')}/oauth/callback"
    google_data = await exchange_google_code(body.code, redirect_uri)

    email = google_data.get("email", "").lower()
    provider_id = google_data.get("sub")
    full_name = google_data.get("name", "")
    avatar_url = google_data.get("picture")

    if not email:
        raise HTTPException(status_code=400, detail="No se pudo obtener el email del proveedor")

    user = (
        db.query(User)
        .filter(User.provider == body.provider, User.provider_id == provider_id)
        .first()
    )

    if not user:
        existing = db.query(User).filter(User.email == email).first()
        if existing and existing.provider:
            raise HTTPException(
                status_code=409,
                detail="Este email ya está vinculado a otra cuenta. Iniciá sesión con tu proveedor original.",
            )
        if existing and not existing.provider:
            existing.provider = body.provider
            existing.provider_id = provider_id
            existing.avatar_url = avatar_url
            existing.email_verified = True
            if not existing.full_name:
                existing.full_name = full_name
            db.commit()
            db.refresh(existing)
            user = existing
        else:
            user = User(
                email=email,
                full_name=full_name,
                provider=body.provider,
                provider_id=provider_id,
                avatar_url=avatar_url,
                email_verified=True,
            )
            db.add(user)
            db.commit()
            db.refresh(user)
            from app.seed import _apply_base_hierarchy_for_user

            _apply_base_hierarchy_for_user(db, user.id)

    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Usuario inactivo")
    if user.is_blocked:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cuenta bloqueada")

    refresh_token = google_data.get("refresh_token")
    if refresh_token:
        user.google_refresh_token = refresh_token
        user.google_refresh_token_hmac = compute_hmac(refresh_token)
        db.commit()

    # Google proves the identity, not the second factor or a pending password
    # change. Return a scoped partial token instead of a full session.
    if user.mfa_enabled:
        partial = create_access_token(
            user.id, expires_minutes=5, scope="mfa", token_version=user.token_version
        )
        _log_audit(db, user.id, "oauth_login_mfa_required", request, details=body.provider)
        return Token(access_token=partial, token_type="bearer", mfa_required=True)

    if user.force_password_change:
        partial = create_access_token(
            user.id, expires_minutes=5, scope="password_change", token_version=user.token_version
        )
        _log_audit(db, user.id, "oauth_login_force_password_change", request, details=body.provider)
        return Token(access_token=partial, token_type="bearer", force_password_change=True)

    _log_audit(db, user.id, "oauth_login", request, details=f"{body.provider}_callback")
    _record_login(db, user)
    LOGIN_ATTEMPTS.labels(method="google", status="success").inc()
    token = _issue_session(response, db, user, request)
    return Token(access_token=token, token_type="bearer")
