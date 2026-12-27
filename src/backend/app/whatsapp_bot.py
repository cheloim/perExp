"""WhatsApp Business API bot, split into domain modules under ``app.whatsapp``.

This composition root keeps historical imports, re-exports handlers/helpers and
hosts the patchable surface resolved by ``app.whatsapp.runtime``.
"""

import httpx

from app.database import SessionLocal
from app.services.bot_reports import _cat_emoji
from app.services.bot_reports import build_cat_levels as _build_cat_levels
from app.telegram.categorization import _instant_categorize
from app.telegram.constants import BUE
from app.telegram.formatting import _format_amount, _format_date_es
from app.telegram.parsing import (
    _extract_card_from_text,
    _extract_card_info,
    _is_bank_notification,
    _match_account_from_text,
    _match_card_from_notification,
    _match_card_from_text,
    _normalize_card_type,
    _parse_expense,
)
from app.telegram.persistence import (
    _installment_args,
    _save_expense,
    _should_ask_installments,
)
from app.whatsapp.api import (
    WHATSAPP_API_URL,
    WHATSAPP_PHONE_ID,
    WHATSAPP_TOKEN,
    mark_as_read,
    send_list_message,
    send_reply_buttons,
    send_text,
)
from app.whatsapp.auth import _handle_auth
from app.whatsapp.callbacks import (
    _handle_button_reply,
    _handle_installment_number,
    _handle_list_reply,
    _set_installments,
)
from app.whatsapp.creation import _handle_account_create_name, _handle_card_create_name
from app.whatsapp.flows import (
    _ask_payment_method,
    _confirm_with_account,
    _confirm_with_card,
    _do_save_expense,
    _handle_bank_notification,
    _parse_expense_async,
    _send_help,
)
from app.whatsapp.formatting import (
    _confirm_text_wa,
    _saved_text_wa,
    _wa_bold,
    _wa_italic,
)
from app.whatsapp.handlers import _handle_text_message, handle_whatsapp_message
from app.whatsapp.runtime import logger
from app.whatsapp.sessions import _clear_session, _get_session, _sessions

__all__ = [
    "BUE",
    "SessionLocal",
    "WHATSAPP_API_URL",
    "WHATSAPP_PHONE_ID",
    "WHATSAPP_TOKEN",
    "_ask_payment_method",
    "_build_cat_levels",
    "_cat_emoji",
    "_clear_session",
    "_confirm_text_wa",
    "_confirm_with_account",
    "_confirm_with_card",
    "_do_save_expense",
    "_extract_card_from_text",
    "_extract_card_info",
    "_format_amount",
    "_format_date_es",
    "_get_session",
    "_handle_account_create_name",
    "_handle_auth",
    "_handle_bank_notification",
    "_handle_button_reply",
    "_handle_card_create_name",
    "_handle_installment_number",
    "_handle_list_reply",
    "_handle_text_message",
    "_installment_args",
    "_instant_categorize",
    "_is_bank_notification",
    "_match_account_from_text",
    "_match_card_from_notification",
    "_match_card_from_text",
    "_normalize_card_type",
    "_parse_expense",
    "_parse_expense_async",
    "_save_expense",
    "_saved_text_wa",
    "_send_help",
    "_sessions",
    "_set_installments",
    "_should_ask_installments",
    "_wa_bold",
    "_wa_italic",
    "handle_whatsapp_message",
    "httpx",
    "logger",
    "mark_as_read",
    "send_list_message",
    "send_reply_buttons",
    "send_text",
]
