"""In-memory WhatsApp conversation sessions keyed by phone hash."""

from app.whatsapp.runtime import bot_module

_sessions: dict[str, dict] = {}


def _get_session(phone_hash: str) -> dict:
    """Get or create a session for a phone number."""
    sessions = bot_module()._sessions
    if phone_hash not in sessions:
        sessions[phone_hash] = {"state": None, "data": {}}
    return sessions[phone_hash]


def _clear_session(phone_hash: str) -> None:
    """Clear a session."""
    bot_module()._sessions.pop(phone_hash, None)
