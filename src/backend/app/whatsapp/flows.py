"""Payment, bank notification, save and help flows for the WhatsApp bot."""

import asyncio
import uuid

from app.models import Account, Card
from app.whatsapp.runtime import bot_module, logger


async def _handle_bank_notification(
    phone: str, phone_hash: str, text: str, parsed: dict, session: dict, user_id: int
) -> None:
    """Handle a bank notification message."""
    bot = bot_module()
    db = bot.SessionLocal()
    try:
        card = bot._match_card_from_notification(
            user_id,
            parsed.get("bank"),
            parsed.get("card_type"),
            parsed.get("card_name"),
            db,
        )

        if not card:
            # For debit, try account matching
            if bot._normalize_card_type(parsed.get("card_type")) == "debito" and parsed.get("bank"):
                account = bot._match_account_from_text(text, user_id, db, bank=parsed.get("bank"))
                if account:
                    await bot._confirm_with_account(
                        phone, phone_hash, account, parsed, session, user_id
                    )
                    return

            # No match — ask for payment method
            desc = parsed.get("description", "")
            amount_str = bot._format_amount(parsed["amount"], parsed.get("currency", "ARS"))
            await bot.send_reply_buttons(
                phone,
                f"🔔 *Notificación bancaria detectada*\n\n"
                f"🛒 {desc}\n"
                f"💰 {amount_str}\n\n"
                "No encontré esta tarjeta. ¿Cómo pagaste?",
                [
                    {"id": "pay:cash", "title": "💵 Efectivo/Transfer."},
                    {"id": "pay:card", "title": "💳 Tarjeta"},
                    {"id": "payment_none", "title": "⏭️ Sin cuenta"},
                ],
            )
            session["state"] = "WAITING_PAYMENT"
            return

        # Card matched — check installments
        installment_info = ""
        installment_args = bot._installment_args(parsed)

        if installment_args:
            total = installment_args["installment_total"]
            number = installment_args["installment_number"]
            amount_is_total = installment_args["amount_is_total"]
            session["data"]["installment_total"] = total
            session["data"]["installment_number"] = number
            session["data"]["amount_is_total"] = amount_is_total
            session["data"]["installment_group_id"] = str(uuid.uuid4())
            installment_amount = (
                round(parsed["amount"] / total, 2) if amount_is_total else parsed["amount"]
            )
            installment_info = (
                f"📋 Cuota {number} de {total}\n"
                f"💰 Cuota: {bot._format_amount(installment_amount, parsed.get('currency', 'ARS'))}"
            )
        elif bot._should_ask_installments(
            bot._instant_categorize(parsed, user_id, db)[0],
            db,
            parsed.get("amount", 0),
            card.card_type,
        ):
            await bot.send_reply_buttons(
                phone,
                "¿Lo pagaste en cuotas?",
                [
                    {"id": "installment:yes", "title": "Sí"},
                    {"id": "installment:no", "title": "No"},
                ],
            )
            session["state"] = "WAITING_INSTALLMENT_QUESTION"
            session["data"]["card_id"] = card.id
            session["data"]["card_selected"] = card.card_name
            session["data"]["card_bank"] = card.bank or ""
            session["data"]["payment_label"] = (
                f"{card.bank} {card.card_name}".strip() if card.bank else card.card_name
            )
            session["data"]["payment_method"] = "tarjeta"
            return

        # Build confirmation
        payment_label = f"{card.bank} {card.card_name}".strip() if card.bank else card.card_name
        session["data"]["card_id"] = card.id
        session["data"]["card_selected"] = card.card_name
        session["data"]["card_bank"] = card.bank or ""
        session["data"]["payment_label"] = payment_label
        session["data"]["payment_method"] = "tarjeta"

        predicted_category_id, _ = bot._instant_categorize(parsed, user_id, db)
        session["data"]["predicted_category_id"] = predicted_category_id

        cat_levels = bot._build_cat_levels(predicted_category_id, db)
        confirm_text = bot._confirm_text_wa(parsed, payment_label, cat_levels, installment_info)

        await bot.send_text(phone, confirm_text)
        session["state"] = "WAITING_CONFIRM"
    finally:
        db.close()


async def _ask_payment_method(phone: str, phone_hash: str, parsed: dict, session: dict) -> None:
    """Ask how the user paid."""
    bot = bot_module()
    desc = parsed.get("description", "")
    amount_str = bot._format_amount(parsed["amount"], parsed.get("currency", "ARS"))

    await bot.send_reply_buttons(
        phone,
        f"🛒 *{desc}* — {amount_str}\n\n¿Cómo pagaste?",
        [
            {"id": "pay:cash", "title": "💵 Efectivo/Transfer."},
            {"id": "pay:card", "title": "💳 Tarjeta"},
            {"id": "payment_none", "title": "⏭️ Sin cuenta"},
        ],
    )
    session["state"] = "WAITING_PAYMENT"


async def _confirm_with_card(
    phone: str, phone_hash: str, card: Card, parsed: dict, session: dict, user_id: int
) -> None:
    """Build confirmation with a matched card."""
    bot = bot_module()
    payment_label = f"{card.bank} {card.card_name}".strip() if card.bank else card.card_name
    session["data"]["card_id"] = card.id
    session["data"]["card_selected"] = card.card_name
    session["data"]["card_bank"] = card.bank or ""
    session["data"]["payment_label"] = payment_label
    session["data"]["payment_method"] = "tarjeta"

    db = bot.SessionLocal()
    try:
        predicted_category_id, _ = bot._instant_categorize(parsed, user_id, db)
        session["data"]["predicted_category_id"] = predicted_category_id

        # Check installments
        if bot._should_ask_installments(
            predicted_category_id, db, parsed.get("amount", 0), card.card_type
        ):
            await bot.send_reply_buttons(
                phone,
                "¿Lo pagaste en cuotas?",
                [
                    {"id": "installment:yes", "title": "Sí"},
                    {"id": "installment:no", "title": "No"},
                ],
            )
            session["state"] = "WAITING_INSTALLMENT_QUESTION"
            return

        cat_levels = bot._build_cat_levels(predicted_category_id, db)
    finally:
        db.close()

    confirm_text = bot._confirm_text_wa(parsed, payment_label, cat_levels)
    await bot.send_text(phone, confirm_text)
    session["state"] = "WAITING_CONFIRM"


async def _confirm_with_account(
    phone: str, phone_hash: str, account: Account, parsed: dict, session: dict, user_id: int
) -> None:
    """Build confirmation with a matched account."""
    bot = bot_module()
    session["data"]["account_id"] = account.id
    session["data"]["payment_label"] = account.name
    session["data"]["payment_method"] = "efectivo_transferencia"

    db = bot.SessionLocal()
    try:
        predicted_category_id, _ = bot._instant_categorize(parsed, user_id, db)
        session["data"]["predicted_category_id"] = predicted_category_id
        cat_levels = bot._build_cat_levels(predicted_category_id, db)
    finally:
        db.close()

    lines = [
        bot._wa_bold(parsed.get("description", "")),
        f"💰 {bot._format_amount(parsed['amount'], parsed.get('currency', 'ARS'))}",
        f"📅 {bot._format_date_es(parsed.get('date', ''))}",
        f"🏦 {account.name}",
    ]
    if cat_levels:
        cat_tree = ""
        indents = ["", "  └ ", "      └ "]
        for i, name in enumerate(cat_levels):
            indent = indents[i] if i < len(indents) else indents[-1]
            cat_tree += f"{indent}{bot._cat_emoji(name)} {name}\n"
        lines.append(cat_tree.strip())
    lines.append("")
    lines.append("¿Lo guardamos? (responde *sí* o *no*)")

    await bot.send_text(phone, "\n".join(lines))
    session["state"] = "WAITING_CONFIRM"


async def _do_save_expense(phone: str, phone_hash: str, session: dict, user_id: int) -> None:
    """Save the expense from session data."""
    bot = bot_module()
    data = session.get("data", {})
    parsed = data.get("parsed")
    if not parsed:
        await bot.send_text(phone, "❌ No hay gasto para guardar.")
        bot._clear_session(phone_hash)
        return

    payment_label = data.get("payment_label", "")
    method = data.get("payment_method", "")
    person = data.get("tg_user", "")
    installment_total = data.get("installment_total")
    installment_group_id = data.get("installment_group_id")
    installment_number = data.get("installment_number")
    amount_is_total = data.get("amount_is_total", True)
    predicted_category_id = data.get("predicted_category_id")

    db = bot.SessionLocal()
    try:
        if method == "tarjeta":
            expense = bot._save_expense(
                parsed,
                payment=data.get("card_selected", ""),
                person=person,
                bank=data.get("card_bank", ""),
                card=data.get("card_selected", ""),
                user_id=user_id,
                installment_total=installment_total,
                installment_group_id=installment_group_id,
                installment_number=installment_number,
                amount_is_total=amount_is_total,
                predicted_category_id=predicted_category_id,
                card_id=data.get("card_id"),
            )
        elif method == "efectivo_transferencia":
            expense = bot._save_expense(
                parsed,
                payment=payment_label,
                person=person,
                user_id=user_id,
                predicted_category_id=predicted_category_id,
                account_id=data.get("account_id"),
            )
        else:
            expense = bot._save_expense(
                parsed,
                payment=payment_label,
                person=person,
                user_id=user_id,
                predicted_category_id=predicted_category_id,
            )

        saved_text = bot._saved_text_wa(expense, payment_label)
        bot._clear_session(phone_hash)
        await bot.send_text(phone, saved_text)
    except Exception as e:
        logger.error("[WA] save expense error: %s", e)
        bot._clear_session(phone_hash)
        await bot.send_text(phone, "❌ Error al guardar el gasto. Intentá de nuevo.")
    finally:
        db.close()


async def _send_help(phone: str) -> None:
    """Send help text."""
    bot = bot_module()
    await bot.send_text(
        phone,
        "📝 *Así registrás tus gastos:*\n\n"
        "Escribime de forma natural:\n"
        '• "farmacity 3200"\n'
        '• "almuerzo con el equipo 8500 pesos"\n'
        '• "uber ayer 1800"\n'
        '• "Netflix U$S 5"\n\n'
        "🔔 *O reenviame notificaciones de tu banco:*\n"
        '• "Compra aprobada Visa ****4521 $15.200 Supermercado"\n'
        '• "Débito Mastercard ****1234 $8.500 Netflix"\n\n'
        "Si detecto los datos de tu tarjeta, te muestro todo junto para confirmar.\n\n"
        "📌 *Comandos:*\n"
        "• *ayuda* — Mostrar esta ayuda\n"
        "• *sí* / *no* — Confirmar o cancelar un gasto",
    )


async def _parse_expense_async(text: str) -> list[dict]:
    """Async wrapper for _parse_expense."""
    return await asyncio.to_thread(bot_module()._parse_expense, text)
