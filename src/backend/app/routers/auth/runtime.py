"""Compatibility hooks for the auth router package.

Submodules resolve mutable collaborators through the package module
``app.routers.auth`` so monkeypatching attributes there (as the test suite
does for rate limits, email delivery, OAuth/Telegram/OIDC helpers, and the
client IP helper) keeps working after the split, mirroring the
``app.telegram.runtime`` pattern.
"""

import sys
from types import ModuleType


def auth_module() -> ModuleType:
    """Return the ``app.routers.auth`` package module.

    Looking it up in ``sys.modules`` avoids a circular import at module load
    time and always returns the live module namespace where tests patch
    collaborators.
    """
    module = sys.modules.get("app.routers.auth")
    if module is None:
        import app.routers.auth as module
    return module


def check_rate_limit(*args, **kwargs):
    return auth_module().check_rate_limit(*args, **kwargs)


def is_account_locked(*args, **kwargs):
    return auth_module().is_account_locked(*args, **kwargs)


def record_failed_login(*args, **kwargs):
    return auth_module().record_failed_login(*args, **kwargs)


def reset_failed_logins(*args, **kwargs):
    return auth_module().reset_failed_logins(*args, **kwargs)


def send_verification_email(*args, **kwargs):
    return auth_module().send_verification_email(*args, **kwargs)


def send_password_reset_email(*args, **kwargs):
    return auth_module().send_password_reset_email(*args, **kwargs)


def exchange_google_code(*args, **kwargs):
    return auth_module().exchange_google_code(*args, **kwargs)


def verify_telegram_webapp(*args, **kwargs):
    return auth_module().verify_telegram_webapp(*args, **kwargs)


def verify_telegram_login_widget(*args, **kwargs):
    return auth_module().verify_telegram_login_widget(*args, **kwargs)


def create_state(*args, **kwargs):
    return auth_module().create_state(*args, **kwargs)


def consume_state(*args, **kwargs):
    return auth_module().consume_state(*args, **kwargs)


def create_login_code(*args, **kwargs):
    return auth_module().create_login_code(*args, **kwargs)


def consume_login_code(*args, **kwargs):
    return auth_module().consume_login_code(*args, **kwargs)


def get_client_ip(request):
    return auth_module()._get_client_ip(request)


def log_audit(*args, **kwargs):
    return auth_module()._log_audit(*args, **kwargs)


def issue_session(*args, **kwargs):
    return auth_module()._issue_session(*args, **kwargs)


def record_login(*args, **kwargs):
    return auth_module()._record_login(*args, **kwargs)
