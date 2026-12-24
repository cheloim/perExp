"""Top-level WhatsApp message routing and text message handling."""

import contextlib

from app.models import Card, User
from app.services.encryption import compute_hmac
from app.whatsapp.runtime import bot_module, logger


async def handle_whatsapp_message(
    phone: str, message_id: str, msg_type: str, msg_data: dict
) -> None:
    """Handle an incoming WhatsApp message.

    Args:
        phone: Sender's phone number (E.164 format, e.g., "5491112345678")
        message_id: WhatsApp message ID
        msg_type: Message type ("text", "interactive", "image", etc.)
        msg_data: Full message object from webhook payload
    """
    bot = bot_module()

    # Non-critical: mark as read (best-effort)
    with contextlib.suppress(Exception):
        await bot.mark_as_read(message_id)

    # Find user by phone hash
    phone_hash = compute_hmac(phone)
    db = bot.SessionLocal()
    try:
        user = db.query(User).filter(User.whatsapp_phone_hash == phone_hash).first()
    finally:
        db.close()

    if not user:
        await bot.send_text(
            phone,
            "👋 ¡Hola! Para usar Oikonomia por WhatsApp, necesitás vincular tu número.\n\n"
            "1. Entrá a la app → Configuración → WhatsApp Bot\n"
            "2. Copiá el código de 12 caracteres\n"
            "3. Mandámelo acá",
        )
        bot._get_session(phone_hash)["state"] = "WAITING_AUTH"
        return

    # Note: whatsapp_verified column doesn't exist on User model.
    # The user is already identified by phone hash match — no extra verification needed.

    session = bot._get_session(phone_hash)
    session["user_id"] = user.id
    session["phone"] = phone

    # Route based on message type
    if msg_type == "text":
        text = msg_data.get("text", {}).get("body", "").strip()
        await bot._handle_text_message(phone, phone_hash, text, session, user)
    elif msg_type == "interactive":
        interactive = msg_data.get("interactive", {})
        interactive_type = interactive.get("type")
        if interactive_type == "button_reply":
            button_id = interactive.get("button_reply", {}).get("id", "")
            await bot._handle_button_reply(phone, phone_hash, button_id, session, user)
        elif interactive_type == "list_reply":
            list_id = interactive.get("list_reply", {}).get("id", "")
            await bot._handle_list_reply(phone, phone_hash, list_id, session, user)
    else:
        await bot.send_text(
            phone,
            "📝 Por ahora solo puedo procesar mensajes de texto. Mandame un gasto o escribí *ayuda*.",
        )


async def _handle_text_message(
    phone: str, phone_hash: str, text: str, session: dict, user: User
) -> None:
    """Handle a text message based on current session state."""
    bot = bot_module()
    state = session.get("state")
    user_id = user.id

    # Authentication flow
    if state == "WAITING_AUTH":
        await bot._handle_auth(phone, phone_hash, text, session, user)
        return

    # Installment number input
    if state == "WAITING_INSTALLMENT_NUMBER":
        await bot._handle_installment_number(phone, phone_hash, text, session, user_id)
        return

    # Account create name
    if state == "WAITING_ACCOUNT_CREATE_NAME":
        await bot._handle_account_create_name(phone, phone_hash, text, session, user_id)
        return

    # Card create name
    if state == "WAITING_CARD_CREATE_NAME":
        await bot._handle_card_create_name(phone, phone_hash, text, session, user_id)
        return

    # Confirm (text-based yes/no)
    if state == "WAITING_CONFIRM":
        lower = text.lower().strip()
        if lower in ("sí", "si", "yes", "s", "guardar", "ok"):
            await bot._do_save_expense(phone, phone_hash, session, user_id)
            return
        elif lower in ("no", "n", "cancelar", "cancel"):
            bot._clear_session(phone_hash)
            await bot.send_text(phone, "❌ Cancelado. Cuando quieras, mandame otro gasto.")
            return
        else:
            # User sent a new message while waiting for confirm — treat as new expense
            bot._clear_session(phone_hash)
            session = bot._get_session(phone_hash)

    # Help
    if text.lower().strip() in ("ayuda", "help", "?", "comandos"):
        await bot._send_help(phone)
        return

    # Parse expense(s)
    parsed_list = await bot._parse_expense_async(text)
    if not parsed_list:
        await bot.send_text(
            phone,
            "🤔 No entendí bien. Mandame un gasto como:\n\n"
            '• "farmacity 3200"\n'
            '• "uber ayer 1800"\n'
            '• "Netflix U$S 5"\n\n'
            "O escribí *ayuda* para ver los comandos.",
        )
        return

    # For single expense, use existing flow with confirmation
    if len(parsed_list) == 1:
        parsed = parsed_list[0]
        session["data"]["parsed"] = parsed
        session["data"]["tg_user"] = user.full_name or ""

        if bot._is_bank_notification(text):
            await bot._handle_bank_notification(phone, phone_hash, text, parsed, session, user_id)
            return

        text_card_name, text_bank, text_card_type = bot._extract_card_from_text(text)
        if text_card_name:
            db = bot.SessionLocal()
            try:
                cards = db.query(Card).filter(Card.user_id == user_id).all()
                matched_card = bot._match_card_from_text(
                    cards, text_card_name, text_bank, text_card_type
                )
                if not matched_card and text_bank and not text_card_name:
                    for card in cards:
                        if card.bank and card.bank.lower() == text_bank.lower():
                            matched_card = card
                            break

                if matched_card:
                    await bot._confirm_with_card(
                        phone, phone_hash, matched_card, parsed, session, user_id
                    )
                    return
            finally:
                db.close()

        db = bot.SessionLocal()
        try:
            matched_account = bot._match_account_from_text(text, user_id, db)
            if matched_account:
                await bot._confirm_with_account(
                    phone, phone_hash, matched_account, parsed, session, user_id
                )
                return
        finally:
            db.close()

        await bot._ask_payment_method(phone, phone_hash, parsed, session)
        return

    # Multiple expenses: save all directly (batch mode)
    text_card_name, text_bank, text_card_type = bot._extract_card_from_text(text)

    db = bot.SessionLocal()
    try:
        cards = db.query(Card).filter(Card.user_id == user_id).all()

        card_id = None
        account_id = None

        matched_card = bot._match_card_from_text(
            cards, text_card_name or "", text_bank, text_card_type
        )
        if not matched_card and text_bank and not text_card_name:
            for card in cards:
                if card.bank and card.bank.lower() == text_bank.lower():
                    matched_card = card
                    break

        if matched_card:
            card_id = matched_card.id
        else:
            matched_account = bot._match_account_from_text(text, user_id, db)
            if matched_account:
                account_id = matched_account.id

        saved_expenses = []
        for parsed_item in parsed_list:
            predicted_category_id, _ = bot._instant_categorize(parsed_item, user_id, db)
            expense = bot._save_expense(
                parsed_item,
                payment="",
                person=user.full_name or "",
                user_id=user_id,
                predicted_category_id=predicted_category_id,
                card_id=card_id,
                account_id=account_id,
            )
            saved_expenses.append(expense)

        lines = [f"✅ *{len(saved_expenses)} gastos guardados:*\n"]
        for i, exp in enumerate(saved_expenses, 1):
            amount_str = bot._format_amount(exp.amount, exp.currency)
            lines.append(f"{i}. {amount_str} — {exp.description}")
        await bot.send_text(phone, "\n".join(lines))
    except Exception as e:
        logger.error("[WA] batch save error: %s", e)
        await bot.send_text(phone, "❌ Error al guardar los gastos. Intentá de nuevo.")
    finally:
        db.close()
