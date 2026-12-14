"""Natural-language expense capture (text messages)."""

import asyncio
import contextlib
import os
import re
import time

from telegram import Update
from telegram.ext import ContextTypes, ConversationHandler

from app.models import Category, Tag
from app.telegram.auth import _HELP_TEXT
from app.telegram.contracts import (
    menu_action,
    saved_batch_keyboard,
    saved_expense_keyboard,
)
from app.telegram.edit_handlers import cmd_deshacer, cmd_editar
from app.telegram.formatting import _cat_levels_from_categories, _saved_batch_text
from app.telegram.parsing import (
    _extract_card_from_text,
    _is_bank_notification,
    _resolve_payment_method,
)
from app.telegram.persistence import _installment_args
from app.telegram.report_handlers import _chunk_message, cmd_cuotas, cmd_gastos
from app.telegram.runtime import bot_module, logger

_UNRECOGNIZED_MESSAGES = [
    "No encontré un monto en tu mensaje. ¿Podés contarme qué gastaste y cuánto?",
    "Necesito al menos el monto para registrar el gasto. ¿Cuánto fue?",
    'No pude identificar el importe. Probá con algo como <i>"supermercado 4500"</i> o <i>"taxi 1200 ayer"</i>.',
    "Hmm, no entendí bien. ¿Podés decirme qué compraste y por cuánto?",
]


async def _process_text_expense(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
    text: str,
    *,
    source: str,
) -> int:
    from app.metrics import TELEGRAM_MESSAGES

    TELEGRAM_MESSAGES.labels(direction="inbound").inc()
    if source == "text":
        chat_id = str(update.effective_chat.id)
        user = update.effective_user
        username = user.username or user.first_name or "unknown" if user else "unknown"
        text_raw = text or ""
        logger.info(
            "[MSG] chat_id=%s user=%s len=%d preview=%s",
            chat_id,
            username,
            len(text_raw),
            text_raw[:80] if text_raw else "(empty)",
        )
    else:
        logger.info("[VOICE] len=%d", len(text))

    auth_user = bot_module()._authenticated_user(update)
    if not auth_user:
        await update.message.reply_text("Primero vinculá tu cuenta con /start.")
        return ConversationHandler.END
    context.user_data["user_id"] = auth_user.id

    text = text.strip()
    normalized = text.lower()

    if normalized in {"ayuda", "help"}:
        await update.message.reply_text(_HELP_TEXT, parse_mode="HTML")
        return ConversationHandler.END

    if normalized in {"editar", "editar gasto"}:
        return await cmd_editar(update, context)

    if normalized in {"deshacer", "deshacer gasto", "undo"}:
        await cmd_deshacer(update, context)
        return ConversationHandler.END

    if _is_bank_notification(text):
        return await bot_module()._handle_bank_notification(
            update, context, text, log_content=source == "text"
        )

    parsed_list = await asyncio.to_thread(
        bot_module()._parse_expense, text, log_content=source == "text"
    )

    if not parsed_list:
        await update.message.reply_text(
            "No pude entender el gasto. Probá: 'gasto 500 en supermercado'",
            parse_mode="HTML",
        )
        return ConversationHandler.END

    text_card_name, text_bank, text_card_type = _extract_card_from_text(text)
    if source == "text":
        logger.info(
            "[CARD_DETECT] text=%r card_name=%r bank=%r card_type=%r",
            text,
            text_card_name,
            text_bank,
            text_card_type,
        )
    else:
        logger.info("[CARD_DETECT] source=voice len=%d", len(text))

    # Clean card/bank words from descriptions
    for parsed_item in parsed_list:
        if text_card_name and parsed_item.get("description"):
            desc = parsed_item["description"]
            for word in [text_card_name, text_bank or ""]:
                if word:
                    desc = re.sub(re.escape(word), "", desc, flags=re.IGNORECASE)
            for word in ["credito", "crédito", "débito", "debito"]:
                desc = re.sub(rf"\b{word}\b", "", desc, flags=re.IGNORECASE)
            parsed_item["description"] = re.sub(r"\s+", " ", desc).strip()

    user_id = context.user_data["user_id"]
    db = bot_module().SessionLocal()
    try:
        # Match card/account once from the message text (applies to all expenses).
        resolution = _resolve_payment_method(
            db,
            user_id,
            text=text,
            card_name=text_card_name,
            bank=text_bank,
            card_type=text_card_type,
        )
        card_id = resolution.card_id
        account_id = resolution.account_id
        matched_tag_ids = list(resolution.tag_ids)
        payment_tag_name = resolution.payment_tag_name
        payment_label = resolution.label
        if source == "text":
            logger.info(
                "[CARD_DETECT] card_id=%s account_id=%s tag_ids=%s payment_tag_name=%r",
                card_id,
                account_id,
                matched_tag_ids,
                payment_tag_name,
            )

        saved_expenses = []
        saved_items = []
        for parsed_item in parsed_list:
            predicted_category_id, cats = bot_module()._instant_categorize(parsed_item, user_id, db)
            cat_levels = _cat_levels_from_categories(predicted_category_id, cats)

            expense = bot_module()._save_expense(
                parsed_item,
                payment="",
                person=update.effective_user.full_name or "",
                user_id=user_id,
                predicted_category_id=predicted_category_id,
                card_id=card_id,
                account_id=account_id,
                tag_ids=matched_tag_ids or None,
                payment_tag_name=payment_tag_name,
                log_content=source == "text",
                **_installment_args(parsed_item),
            )
            saved_expenses.append(expense)
            saved_items.append((expense, cat_levels))

        if not saved_expenses:
            await update.message.reply_text(
                "No pude guardar ningún gasto.",
                parse_mode="HTML",
            )
            return ConversationHandler.END

        # Build combined response
        context.user_data["last_expense_id"] = saved_expenses[-1].id
        context.user_data["last_expense_time"] = time.time()

        if len(saved_expenses) == 1:
            expense = saved_expenses[0]
            cat = (
                db.query(Category).filter(Category.id == expense.category_id).first()
                if expense.category_id
                else None
            )
            expense_tags = []
            if expense.id:
                from app.models import ExpenseTag

                expense_tags = (
                    db.query(Tag)
                    .join(ExpenseTag, ExpenseTag.tag_id == Tag.id)
                    .filter(ExpenseTag.expense_id == expense.id, Tag.group_name != "categoria")
                    .all()
                )

            await update.message.reply_text(
                bot_module()._quick_saved_text(expense, cat.name if cat else None, expense_tags),
                reply_markup=saved_expense_keyboard(expense.id),
            )
        else:
            context.user_data["last_batch_ids"] = ",".join(
                str(expense.id) for expense in saved_expenses
            )
            keyboard = saved_batch_keyboard(os.getenv("FRONTEND_URL", ""))
            text = _saved_batch_text(saved_items, payment_label=payment_label)
            for index, chunk in enumerate(_chunk_message(text)):
                await update.message.reply_text(
                    chunk,
                    parse_mode="HTML",
                    reply_markup=keyboard if index == 0 else None,
                )

        return ConversationHandler.END
    except Exception as e:
        if source == "text":
            logger.error("Error saving manual expense: %s", e, exc_info=True)
        else:
            logger.error("Error saving private voice expense (%s)", type(e).__name__)
        with contextlib.suppress(Exception):
            await update.message.reply_text(
                "⚠️ Hubo un error al guardar los gastos. Intentá de nuevo.",
                parse_mode="HTML",
            )
        return ConversationHandler.END
    finally:
        db.close()


async def handle_message(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
    action = menu_action(update.message.text or "")
    if action == "gasto":
        await update.message.reply_text(
            "Mandame el gasto, por ejemplo: <i>farmacity 3200</i>.",
            parse_mode="HTML",
        )
        return ConversationHandler.END
    if action == "resumen":
        await cmd_gastos(update, context)
        return ConversationHandler.END
    if action == "cuotas":
        await cmd_cuotas(update, context)
        return ConversationHandler.END

    return await bot_module()._process_text_expense(
        update,
        context,
        update.message.text or "",
        source="text",
    )


async def handle_unsupported_message(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Handle non-text messages (photos, stickers, voice notes, etc.)."""
    msg = update.message
    msg_type = "unknown"
    if msg.photo:
        msg_type = "photo"
    elif msg.sticker:
        msg_type = "sticker"
    elif msg.voice or msg.audio:
        msg_type = "voice/audio"
    elif msg.video or msg.video_note:
        msg_type = "video"
    elif msg.document:
        msg_type = "document"
    elif msg.location:
        msg_type = "location"
    elif msg.contact:
        msg_type = "contact"

    chat_id = str(msg.chat_id) if msg.chat_id else "unknown"
    user = msg.from_user
    username = user.username or user.first_name or "unknown" if user else "unknown"
    logger.info(
        "[UNSUPPORTED] chat_id=%s user=%s type=%s",
        chat_id,
        username,
        msg_type,
    )

    await msg.reply_text(
        "📌 Este tipo de mensaje no está soportado por el bot. "
        "Mandame un texto con el gasto o usá /ayuda para ver los comandos disponibles."
    )
