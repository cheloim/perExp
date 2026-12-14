"""Authentication, session validation and the /start flow."""

import os
from datetime import datetime

from telegram import Update
from telegram.ext import ContextTypes, ConversationHandler

from app.models import User
from app.telegram.constants import WAITING_AUTH
from app.telegram.contracts import (
    ASSISTANT_NAME,
    PRODUCT_NAME,
    help_text,
    linked_reply_keyboard,
)
from app.telegram.formatting import _escape_html
from app.telegram.runtime import bot_module, logger


def _is_private_chat(update: Update) -> bool:
    chat = update.effective_chat
    return bool(chat and getattr(chat, "type", "") == "private")


async def _reject_group_link(update: Update) -> None:
    await update.message.reply_text(
        f"🔒 Para vincular tu cuenta, escribime en un chat privado con {ASSISTANT_NAME}. "
        "No compartas tu clave en un grupo."
    )


async def start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    if not _is_private_chat(update):
        await _reject_group_link(update)
        return ConversationHandler.END

    chat_id = str(update.effective_chat.id)

    # Handle deep link: /start CODIGO (auto-linking from web)
    if context.args and len(context.args) == 1:
        key = context.args[0].strip()
        db = bot_module().SessionLocal()
        try:
            user = db.query(User).filter(User.telegram_key == key).first()
            if user:
                from app.services.encryption import compute_hmac

                # Check if key has expired (2 minutes)
                if user.telegram_key_expires and datetime.utcnow() > user.telegram_key_expires:
                    await update.message.reply_text(
                        "⏰ El código expiró. Generá uno nuevo desde la plataforma.",
                        parse_mode="HTML",
                    )
                    return ConversationHandler.END

                user.telegram_chat_id = chat_id
                user.telegram_chat_hash = compute_hmac(chat_id)
                user.telegram_key = None
                user.telegram_key_expires = None
                db.commit()
                db.refresh(user)

                frontend_url = os.getenv("FRONTEND_URL", "")
                reply_markup = linked_reply_keyboard(frontend_url)
                await update.message.reply_text(
                    f"🎉 ¡Listo, <b>{_escape_html(user.full_name)}</b>! "
                    "Tu cuenta está conectada.\n\n"
                    "Ahora podés mandarme gastos, audios, fotos del comprobante "
                    "o reenviar una notificación del banco.\n\n"
                    "Usá el botón de abajo para abrir Oikonomia o /ayuda para ver los comandos.",
                    parse_mode="HTML",
                    reply_markup=reply_markup,
                )
                return ConversationHandler.END
            else:
                await update.message.reply_text(
                    "❌ Código inválido o ya usado. Generá uno nuevo desde la plataforma.",
                    parse_mode="HTML",
                )
                return ConversationHandler.END
        finally:
            db.close()

    # No deep link argument — existing behavior
    db = bot_module().SessionLocal()
    try:
        from app.services.encryption import compute_hmac

        chat_hash = compute_hmac(chat_id)
        user = db.query(User).filter(User.telegram_chat_hash == chat_hash).first()
        if user:
            frontend_url = os.getenv("FRONTEND_URL", "")
            reply_markup = linked_reply_keyboard(frontend_url)
            await update.message.reply_text(
                f"¡Hola <b>{_escape_html(user.full_name)}</b>! 👋 ¿Qué gastaste hoy?\n\n"
                "Mandame un gasto o usá /ayuda para ver los comandos disponibles.",
                parse_mode="HTML",
                reply_markup=reply_markup,
            )
            return ConversationHandler.END
    finally:
        db.close()

    await update.message.reply_text(
        f"👋 ¡Hola! Soy <b>{ASSISTANT_NAME}</b>, el asistente de "
        f"<b>{PRODUCT_NAME}</b>.\n\n"
        "Podés mandarme un gasto, un audio, una foto del comprobante o "
        "reenviar una notificación del banco.\n\n"
        "Para empezar, ingresá tu clave de 12 caracteres.\n"
        "La encontrás en Oikonomia → Configuración → Telegram.",
        parse_mode="HTML",
    )
    return WAITING_AUTH


async def handle_auth(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    if not _is_private_chat(update):
        await _reject_group_link(update)
        return ConversationHandler.END

    key = update.message.text.strip()
    chat_id = str(update.effective_chat.id)
    db = bot_module().SessionLocal()
    try:
        user = db.query(User).filter(User.telegram_key == key).first()
        if not user:
            await update.message.reply_text("Clave incorrecta. Intentá de nuevo.")
            return WAITING_AUTH
        user.telegram_chat_id = chat_id
        from app.services.encryption import compute_hmac

        user.telegram_chat_hash = compute_hmac(chat_id)
        logger.info(
            "Telegram link: user_id=%s, chat_id=%s (type=%s), hash_prefix=%s",
            user.id,
            chat_id,
            type(chat_id).__name__,
            user.telegram_chat_hash[:16],
        )
        user.telegram_key = None  # Invalidate key after use
        db.commit()
        db.refresh(user)
        frontend_url = os.getenv("FRONTEND_URL", "")
        reply_markup = linked_reply_keyboard(frontend_url)
        await update.message.reply_text(
            f"🎉 ¡Listo, <b>{_escape_html(user.full_name)}</b>! Tu cuenta está conectada.\n\n"
            "Mandame un gasto como le dirías a un amigo:\n"
            '<i>"gasté 1500 en farmacity"</i>\n'
            '<i>"uber 3200 ayer"</i>\n'
            '<i>"Netflix U$S 5"</i>\n\n'
            "Usá /ayuda para ver los comandos o el menú de abajo para abrir Oikonomia.",
            parse_mode="HTML",
            reply_markup=reply_markup,
        )
        return ConversationHandler.END
    finally:
        db.close()


_HELP_TEXT = help_text()


async def _validate_session(update: Update, context: ContextTypes.DEFAULT_TYPE) -> bool:
    """Validate that the user's session is still active. Returns True if valid."""
    chat_id = str(update.effective_chat.id)
    user = bot_module()._get_user_by_chat_id(chat_id)
    if not user or user.id != context.user_data.get("user_id"):
        query = update.callback_query
        await query.answer()
        await query.edit_message_text(
            "🔒 Tu sesión fue desconectada desde la web.\nUsá /start para reconectarte."
        )
        return False
    return True


def _authenticated_user(update: Update) -> User | None:
    chat = update.effective_chat
    if chat is None:
        return None
    return bot_module()._get_user_by_chat_id(str(chat.id))
