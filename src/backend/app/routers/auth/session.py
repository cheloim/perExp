"""Session lifecycle endpoints: login, MFA completion, profile, password, logout."""

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.metrics import LOGIN_ATTEMPTS
from app.models import User
from app.schemas import (
    ChangePasswordRequest,
    DeleteAccountRequest,
    ForceChangePasswordRequest,
    LoginRequest,
    MFALoginRequest,
    Token,
    UserResponse,
)
from app.services.auth import (
    RefreshTokenError,
    create_access_token,
    get_current_user,
    get_password_hash,
    revoke_all_refresh_tokens,
    revoke_refresh_token,
    rotate_refresh_token,
    verify_password,
)
from app.services.mfa import verify_totp

from .runtime import (
    check_rate_limit,
    is_account_locked,
    record_failed_login,
    reset_failed_logins,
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
from .shared import (
    REFRESH_COOKIE_NAME,
    _clear_auth_cookie,
    _clear_refresh_cookie,
    _set_auth_cookie,
    _set_refresh_cookie,
    logger,
)

router = APIRouter()


@router.post(
    "/login",
    response_model=Token,
    summary="Login with email and password",
    description="Authenticates a user by email and password. Returns an MFA partial token if MFA is enabled, a force-change token if password change is required, or a full access token on success.",
)
def login(body: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    # Rate limit check
    client_ip = _get_client_ip(request)
    allowed, retry_after = check_rate_limit(client_ip, "login")
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Demasiados intentos. Intentá de nuevo en {retry_after} segundos",
            headers={"Retry-After": str(retry_after)},
        )

    user = db.query(User).filter(User.email == body.email.lower().strip()).first()

    if not user or not verify_password(body.password, user.hashed_password):
        if user:
            remaining = record_failed_login(user.id)
            _log_audit(db, user.id, "login_failed", request)
            if remaining == 0:
                LOGIN_ATTEMPTS.labels(method="password", status="locked").inc()
                raise HTTPException(
                    status_code=status.HTTP_423_LOCKED,
                    detail="Cuenta bloqueada por 15 minutos por demasiados intentos fallidos",
                )
        LOGIN_ATTEMPTS.labels(method="password", status="failed").inc()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email o contraseña incorrectos",
        )

    # Check account lockout
    locked, retry_after = is_account_locked(user.id)
    if locked:
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED,
            detail=f"Cuenta bloqueada. Intentá de nuevo en {retry_after} segundos",
            headers={"Retry-After": str(retry_after)},
        )

    # Check admin block
    if user.is_blocked:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cuenta bloqueada por un administrador",
        )

    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Usuario inactivo")

    # Check email verification
    if not user.email_verified and user.provider is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Verificá tu email antes de iniciar sesión",
        )

    # Reset failed attempts on successful password verification
    reset_failed_logins(user.id)

    # Check MFA
    if user.mfa_enabled:
        # Return a partial token that cannot open the API until the second
        # factor is verified.
        partial_token = create_access_token(
            user.id, expires_minutes=5, scope="mfa", token_version=user.token_version
        )
        _log_audit(db, user.id, "login_mfa_required", request)
        return Token(
            access_token=partial_token,
            token_type="bearer",
            mfa_required=True,
        )

    # Check forced password change
    if user.force_password_change:
        force_token = create_access_token(
            user.id, expires_minutes=5, scope="password_change", token_version=user.token_version
        )
        _log_audit(db, user.id, "login_force_password_change", request)
        return Token(
            access_token=force_token,
            token_type="bearer",
            force_password_change=True,
        )

    _log_audit(db, user.id, "login_success", request)
    _record_login(db, user)
    LOGIN_ATTEMPTS.labels(method="password", status="success").inc()
    token = _issue_session(response, db, user, request)
    return Token(access_token=token, token_type="bearer")


@router.post(
    "/login/mfa",
    response_model=Token,
    summary="Complete MFA login",
    description="Verifies a TOTP code using a partial MFA token and returns a full access token.",
)
def login_mfa(
    body: MFALoginRequest, request: Request, response: Response, db: Session = Depends(get_db)
):
    # Validate the partial token
    import jwt
    from jwt import PyJWTError as JWTError

    from app.services.auth import ALGORITHM, JWT_SECRET, SECRET_KEY

    try:
        try:
            payload = jwt.decode(body.token, JWT_SECRET, algorithms=[ALGORITHM])
        except JWTError:
            if JWT_SECRET != SECRET_KEY:
                payload = jwt.decode(body.token, SECRET_KEY, algorithms=[ALGORITHM])
            else:
                raise
        user_id: str | None = payload.get("sub")
        if user_id is None:
            raise HTTPException(status_code=401, detail="Token inválido")
        if payload.get("scope") != "mfa":
            raise HTTPException(status_code=401, detail="Token inválido para MFA")
    except JWTError:
        raise HTTPException(status_code=401, detail="Token inválido o expirado")

    user = db.get(User, int(user_id))
    if user is None or not user.is_active:
        raise HTTPException(status_code=401, detail="Token inválido")

    if not user.mfa_enabled or not user.mfa_secret:
        raise HTTPException(status_code=400, detail="MFA no está habilitado")

    # Rate limit MFA attempts
    allowed, retry_after = check_rate_limit(f"mfa:{user.id}", "mfa")
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Demasiados intentos de MFA. Intentá de nuevo en {retry_after} segundos",
            headers={"Retry-After": str(retry_after)},
        )

    if not verify_totp(user.mfa_secret, body.code):
        _log_audit(db, user.id, "mfa_failed", request)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Código MFA incorrecto",
        )

    _log_audit(db, user.id, "login_success", request, details="mfa_verified")
    _record_login(db, user)
    # MFA is done, but a forced password change still applies. Do not start a
    # full session before the user completes it.
    if user.force_password_change:
        token = create_access_token(
            user.id, expires_minutes=5, scope="password_change", token_version=user.token_version
        )
        _set_auth_cookie(response, token)
        return Token(access_token=token, token_type="bearer", force_password_change=True)

    token = _issue_session(response, db, user, request)
    return Token(access_token=token, token_type="bearer")


@router.get(
    "/me",
    response_model=UserResponse,
    summary="Get current user profile",
    description="Returns the authenticated user's profile information.",
)
def me(current_user: User = Depends(get_current_user)):
    return current_user


@router.put(
    "/me/onboarding",
    response_model=UserResponse,
    summary="Mark onboarding as completed",
    description="Sets the current user's onboarding flag to true so the onboarding flow is not shown again.",
)
def mark_onboarding_completed(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    current_user.onboarding_completed = True
    db.commit()
    db.refresh(current_user)
    return current_user


@router.delete(
    "/me",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete current user account",
    description="Permanently deletes the authenticated user and all associated data after verifying their password.",
)
def delete_my_account(
    body: DeleteAccountRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Delete the current user account and all associated data."""
    if not verify_password(body.current_password, current_user.hashed_password):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Contraseña incorrecta")

    user_id = current_user.id
    _log_audit(db, user_id, "account_deleted", request)

    from app.services.account_deletion import delete_user_and_all_data

    delete_user_and_all_data(db, current_user)


@router.put(
    "/password",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Change user password",
    description="Changes the authenticated user's password after verifying the current password.",
)
def change_password(
    body: ChangePasswordRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Rate limit password change attempts
    ip = _get_client_ip(request)
    allowed, retry_after = check_rate_limit(ip, "password_change")
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Demasiados intentos. Probá en {retry_after} segundos.",
        )
    if not verify_password(body.current_password, current_user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Contraseña actual incorrecta"
        )
    current_user.hashed_password = get_password_hash(body.new_password)
    current_user.force_password_change = False
    current_user.token_version = int(current_user.token_version or 0) + 1
    revoke_all_refresh_tokens(db, current_user.id, reason="password_changed")
    db.commit()
    _log_audit(db, current_user.id, "password_changed", request)


@router.post(
    "/force-change-password",
    response_model=Token,
    summary="Force password change with token",
    description="Changes the password using a short-lived token issued when a forced password change is required. No current password needed.",
)
def force_change_password(
    body: ForceChangePasswordRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    """Force password change using a short-lived token (no current password required)."""
    import jwt
    from jwt import PyJWTError as JWTError

    from app.services.auth import ALGORITHM, JWT_SECRET, SECRET_KEY

    try:
        try:
            payload = jwt.decode(body.token, JWT_SECRET, algorithms=[ALGORITHM])
        except JWTError:
            if JWT_SECRET != SECRET_KEY:
                payload = jwt.decode(body.token, SECRET_KEY, algorithms=[ALGORITHM])
            else:
                raise
        user_id: str | None = payload.get("sub")
        if user_id is None:
            raise HTTPException(status_code=401, detail="Token inválido")
        if payload.get("scope") != "password_change":
            raise HTTPException(status_code=401, detail="Token inválido para cambio de contraseña")
    except JWTError:
        raise HTTPException(status_code=401, detail="Token inválido o expirado")

    user = db.get(User, int(user_id))
    if user is None or not user.is_active:
        raise HTTPException(status_code=401, detail="Token inválido")

    if not user.force_password_change:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No se requiere cambio de contraseña",
        )

    user.hashed_password = get_password_hash(body.new_password)
    user.force_password_change = False
    user.token_version = int(user.token_version or 0) + 1
    revoke_all_refresh_tokens(db, user.id, reason="password_changed")
    db.commit()

    _log_audit(db, user.id, "force_password_changed", request)
    token = _issue_session(response, db, user, request)
    return Token(access_token=token, token_type="bearer")


@router.post(
    "/refresh",
    response_model=Token,
    summary="Rotate the refresh token",
    description=(
        "Exchanges the httpOnly refresh cookie for a new access token and a new "
        "refresh cookie. Does not need a valid access token: that is the point."
    ),
)
def refresh_token(request: Request, response: Response, db: Session = Depends(get_db)):
    ip = _get_client_ip(request)
    allowed, retry_after = check_rate_limit(ip, "token_refresh")
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Demasiados intentos. Probá en {retry_after} segundos.",
        )

    raw_refresh = request.cookies.get(REFRESH_COOKIE_NAME)
    if not raw_refresh:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sesión expirada. Iniciá sesión nuevamente.",
        )

    try:
        user, new_refresh = rotate_refresh_token(
            db,
            raw_refresh,
            user_agent=request.headers.get("User-Agent", ""),
            ip_address=ip,
        )
    except RefreshTokenError as exc:
        _clear_auth_cookie(response)
        _clear_refresh_cookie(response)
        logger.warning("Refresh token rejected for %s: %s", ip, exc)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sesión expirada. Iniciá sesión nuevamente.",
        ) from exc

    token = create_access_token(user.id, token_version=user.token_version)
    _set_auth_cookie(response, token)
    _set_refresh_cookie(response, new_refresh)
    return Token(access_token=token, token_type="bearer")


@router.post(
    "/logout",
    summary="Logout",
    description="Revokes this device's refresh token and clears both auth cookies.",
)
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    raw_refresh = request.cookies.get(REFRESH_COOKIE_NAME)
    if raw_refresh:
        revoke_refresh_token(db, raw_refresh)
    _clear_auth_cookie(response)
    _clear_refresh_cookie(response)
    return {"detail": "Sesión cerrada"}


@router.post(
    "/logout-all",
    summary="Logout all devices",
    description="Invalidates every access and refresh token issued for this user.",
)
def logout_all(
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    current_user.token_version = int(current_user.token_version or 0) + 1
    revoke_all_refresh_tokens(db, current_user.id, reason="logout_all")
    db.commit()
    _clear_auth_cookie(response)
    _clear_refresh_cookie(response)
    return {"detail": "Sesiones cerradas en todos los dispositivos"}


class WhatsNewDismissRequest(BaseModel):
    version: str


@router.put(
    "/me/whats-new-dismiss",
    response_model=UserResponse,
    summary="Dismiss What's New popup for a version",
    description="Records that the user has dismissed the What's New popup for a specific version. This preference syncs across all devices.",
)
def dismiss_whats_new(
    body: WhatsNewDismissRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    current_user.whats_new_dismissed_version = body.version
    db.commit()
    db.refresh(current_user)
    return current_user
