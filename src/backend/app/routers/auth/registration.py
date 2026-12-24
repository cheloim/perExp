"""Account registration, email verification, and password reset endpoints."""

import contextlib
import os
import secrets
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.schemas import (
    EmailVerificationRequest,
    ForgotPasswordRequest,
    ResetPasswordRequest,
    Token,
    UserCreate,
)
from app.services.auth import get_password_hash, revoke_all_refresh_tokens

from .runtime import (
    check_rate_limit,
    send_password_reset_email,
    send_verification_email,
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

router = APIRouter()


@router.post(
    "/register",
    response_model=Token,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new user",
    description="Creates a new user account, applies the base category hierarchy, and sends a verification email.",
)
def register(body: UserCreate, request: Request, response: Response, db: Session = Depends(get_db)):
    # Rate limit check
    client_ip = _get_client_ip(request)
    allowed, retry_after = check_rate_limit(client_ip, "register")
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Demasiados registros. Intentá de nuevo en {retry_after} segundos",
            headers={"Retry-After": str(retry_after)},
        )

    email = body.email.lower().strip()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="El email ya está registrado"
        )

    # Generate email verification token
    verification_token = secrets.token_hex(32)

    user = User(
        full_name=body.full_name,
        email=email,
        hashed_password=get_password_hash(body.password),
        email_verification_token=verification_token,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    from app.seed import _apply_base_hierarchy_for_user

    _apply_base_hierarchy_for_user(db, user.id)

    # Send verification email
    base_url = os.getenv("FRONTEND_URL", "http://localhost:8082")
    import contextlib

    with contextlib.suppress(Exception):
        send_verification_email(user.email, verification_token, base_url)

    _log_audit(db, user.id, "register", request)
    token = _issue_session(response, db, user, request)

    # Sync user to Grafana (background, non-blocking)
    try:
        from app.services.grafana_sync import sync_user_to_grafana

        sync_user_to_grafana(user.email, user.full_name, user.is_admin)
    except Exception:
        pass  # non-critical

    return Token(access_token=token, token_type="bearer")


@router.post(
    "/verify-email",
    status_code=status.HTTP_200_OK,
    summary="Verify email address",
    description="Validates an email verification token and marks the user's email as verified.",
)
def verify_email(body: EmailVerificationRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email_verification_token == body.token).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Token de verificación inválido",
        )
    user.email_verified = True
    user.email_verification_token = None
    db.commit()
    return {"detail": "Email verificado correctamente"}


@router.post(
    "/resend-verification",
    status_code=status.HTTP_200_OK,
    summary="Resend verification email",
    description="Sends a new email verification link if the user's email has not yet been verified.",
)
def resend_verification(body: ForgotPasswordRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == body.email.lower().strip()).first()
    if not user or user.email_verified:
        return {"detail": "Si el email existe y no fue verificado, recibirás un enlace"}

    verification_token = secrets.token_hex(32)
    user.email_verification_token = verification_token
    db.commit()

    base_url = os.getenv("FRONTEND_URL", "http://localhost:8082")
    with contextlib.suppress(Exception):
        send_verification_email(user.email, verification_token, base_url)

    return {"detail": "Si el email existe y no fue verificado, recibirás un enlace"}


RESET_TOKEN_EXPIRY_MINUTES = 15


@router.post(
    "/forgot-password",
    status_code=status.HTTP_200_OK,
    summary="Request password reset",
    description="Sends a password reset link to the user's email if the account exists. Always returns success to prevent email enumeration.",
)
def forgot_password(body: ForgotPasswordRequest, request: Request, db: Session = Depends(get_db)):
    # Rate limit check
    client_ip = _get_client_ip(request)
    allowed, retry_after = check_rate_limit(client_ip, "forgot_password")
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Demasiados intentos. Intentá de nuevo en {retry_after} segundos",
            headers={"Retry-After": str(retry_after)},
        )

    user = db.query(User).filter(User.email == body.email.lower().strip()).first()
    if not user:
        return {"detail": "Si el email existe, recibirás un enlace para restablecer tu contraseña"}

    token = secrets.token_hex(32)
    user.reset_token = token
    user.reset_token_expires = datetime.utcnow() + timedelta(minutes=RESET_TOKEN_EXPIRY_MINUTES)
    db.commit()

    base_url = os.getenv("FRONTEND_URL", "http://localhost:8082")
    send_password_reset_email(user.email, token, base_url)

    _log_audit(db, user.id, "forgot_password", request)
    return {"detail": "Si el email existe, recibirás un enlace para restablecer tu contraseña"}


@router.post(
    "/reset-password",
    status_code=status.HTTP_200_OK,
    summary="Reset password with token",
    description="Resets the user's password using a valid reset token received via email.",
)
def reset_password(body: ResetPasswordRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.reset_token == body.token).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Token inválido o expirado",
        )

    if user.reset_token_expires and user.reset_token_expires < datetime.utcnow():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Token inválido o expirado",
        )

    user.hashed_password = get_password_hash(body.new_password)
    user.reset_token = None
    user.reset_token_expires = None
    user.token_version = int(user.token_version or 0) + 1
    revoke_all_refresh_tokens(db, user.id, reason="password_reset")
    db.commit()

    return {"detail": "Contraseña actualizada correctamente"}
