import base64
import hashlib
import logging
import os

from cryptography.fernet import Fernet

from app.text_search import (  # noqa: F401 — re-exported for existing callers
    compute_hmac,
    tokenize_description,
)

logger = logging.getLogger(__name__)

_fernet_instance = None


def get_fernet() -> Fernet:
    """Singleton Fernet instance.

    Uses ENCRYPTION_KEY if set (standalone Fernet key, 32 url-safe base64 chars).
    Falls back to deriving from SECRET_KEY for backward compatibility.
    """
    global _fernet_instance
    if _fernet_instance is None:
        enc_key = os.getenv("ENCRYPTION_KEY", "")
        if enc_key:
            # Standalone Fernet key (generate with: python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())")
            _fernet_instance = Fernet(enc_key.encode())
        else:
            secret = os.getenv("SECRET_KEY", "")
            if len(secret) < 32:
                raise RuntimeError("SECRET_KEY must be at least 32 characters")
            key = hashlib.sha256(secret.encode()).digest()
            _fernet_instance = Fernet(base64.urlsafe_b64encode(key))
    return _fernet_instance


def encrypt_value(value: str) -> str:
    """Encrypt a string value using Fernet."""
    if not value:
        return value
    return get_fernet().encrypt(value.encode()).decode()


def decrypt_value(value: str) -> str:
    """Decrypt a Fernet-encrypted value. Falls back to '[encrypted]' if decryption fails."""
    if not value:
        return value
    try:
        return get_fernet().decrypt(value.encode()).decode()
    except Exception as e:
        logger.warning(f"Decryption failed for value starting with '{value[:30]}...': {e}")
        return "[encrypted]"


def is_encrypted(value: str) -> bool:
    """Check if a value looks like it's Fernet-encrypted.

    Checks if value starts with Fernet token prefix 'gAAAAAB' which indicates
    it was encrypted with Fernet. This is more robust than trying to decrypt
    which may fail if the key has changed.

    Note: Comparison is case-insensitive to handle tokenized/lowercased values.
    """
    if not value:
        return False
    # Fernet tokens always start with 'gAAAAAB' (version byte + timestamp)
    # Use case-insensitive comparison to handle tokenized values
    return value.upper().startswith("GAAAAAB")


def verify_key_works() -> bool:
    """Verify the current SECRET_KEY can encrypt and decrypt."""
    try:
        test = "key_verification_test"
        encrypted = encrypt_value(test)
        decrypted = decrypt_value(encrypted)
        return decrypted == test
    except Exception:
        return False
