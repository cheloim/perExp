"""Interactive button, list and installment callbacks for the WhatsApp bot."""

import uuid

from app.models import Account, Card, User
from app.whatsapp.runtime import bot_module


async def _handle_button_reply(
    phone: str, phone_hash: str, button_id: str, session: dict, user: User
) -> None:
    """Handle interactive button replies."""
    bot = bot_module()
    state = session.get("state")
    data = session.get("data", {})
    user_id = user.id

    # Payment method selection
    if state == "WAITING_PAYMENT" or button_id.startswith("pay:"):
        if button_id == "pay:cash":
            session["data"]["payment_method"] = "efectivo_transferencia"
            db = bot.SessionLocal()
            try:
                accounts = db.query(Account).filter(Account.user_id == user_id).all()
            finally:
                db.close()

            if not accounts:
                await bot.send_text(
                    phone,
                    "🏦 No tenés cuentas registradas.\n\n"
                    "¿Qué nombre le ponemos a tu cuenta?\n"
                    "Ejemplo: *Mercado Pago*, *Efectivo*, *Santander*",
                )
                session["state"] = "WAITING_ACCOUNT_CREATE_NAME"
                return

            # Show account list
            sections = [
                {
                    "title": "Tus cuentas",
                    "rows": [
                        {
                            "id": f"acct:{a.id}",
                            "title": a.name[:20],
                            "description": a.type,
                        }
                        for a in accounts
                    ],
                }
            ]
            await bot.send_list_message(
                phone,
                "¿Desde qué cuenta?",
                "Seleccionar cuenta",
                sections,
            )
            session["state"] = "WAITING_ACCOUNT_SELECT"
            return

        elif button_id == "pay:card":
            session["data"]["payment_method"] = "tarjeta"
            db = bot.SessionLocal()
            try:
                cards = db.query(Card).filter(Card.user_id == user_id).all()
            finally:
                db.close()

            if not cards:
                await bot.send_text(
                    phone,
                    "💳 No tenés tarjetas registradas.\n\n"
                    "¿Qué tarjeta fue? (ej: *Visa Galicia*, *Mastercard Santander*)",
                )
                session["state"] = "WAITING_CARD_CREATE_NAME"
                return

            # Group by bank
            by_bank: dict[str, list[Card]] = {}
            for c in cards:
                bank = c.bank or "Sin banco"
                by_bank.setdefault(bank, []).append(c)

            sections = []
            for bank, bank_cards in by_bank.items():
                sections.append(
                    {
                        "title": bank[:20],
                        "rows": [
                            {
                                "id": f"card:{c.id}",
                                "title": c.card_name[:20],
                                "description": f"{c.card_type} — {bank}",
                            }
                            for c in bank_cards
                        ],
                    }
                )

            await bot.send_list_message(
                phone,
                "¿Qué tarjeta?",
                "Seleccionar tarjeta",
                sections,
            )
            session["state"] = "WAITING_CARD_SELECT"
            return

        elif button_id == "payment_none":
            session["data"]["payment_method"] = "none"
            session["data"]["payment_label"] = "Sin cuenta"
            session["data"].pop("card_id", None)
            session["data"].pop("account_id", None)
            db = bot.SessionLocal()
            try:
                predicted_category_id, _ = bot._instant_categorize(
                    session.get("data", {}).get("parsed", {}), user_id, db
                )
                session["data"]["predicted_category_id"] = predicted_category_id
                cat_levels = bot._build_cat_levels(predicted_category_id, db)
            finally:
                db.close()
            parsed = session.get("data", {}).get("parsed", {})
            confirm_text = bot._confirm_text_wa(parsed, "Sin cuenta", cat_levels)
            await bot.send_text(phone, confirm_text)
            session["state"] = "WAITING_CONFIRM"
            return

    # Installment question
    if state == "WAITING_INSTALLMENT_QUESTION" or button_id.startswith("installment:"):
        if button_id == "installment:yes":
            await bot.send_text(phone, "¿Cuántas cuotas? (Escribí un número entre 2 y 60)")
            session["state"] = "WAITING_INSTALLMENT_NUMBER"
            return
        elif button_id == "installment:no":
            # Go to confirmation
            db = bot.SessionLocal()
            try:
                predicted_category_id = data.get("predicted_category_id")
                cat_levels = bot._build_cat_levels(predicted_category_id, db)
            finally:
                db.close()
            confirm_text = bot._confirm_text_wa(
                data.get("parsed", {}),
                data.get("payment_label", ""),
                cat_levels,
            )
            await bot.send_text(phone, confirm_text)
            session["state"] = "WAITING_CONFIRM"
            return

    # Installment number from button (if we ever add quick buttons for common numbers)
    if button_id.startswith("inst:"):
        count = int(button_id.split(":")[1])
        await bot._set_installments(phone, phone_hash, count, session, user_id)
        return

    await bot.send_text(phone, "🤔 No entendí. Escribí *ayuda* para ver los comandos.")


async def _handle_list_reply(
    phone: str, phone_hash: str, list_id: str, session: dict, user: User
) -> None:
    """Handle interactive list replies."""
    bot = bot_module()
    user_id = user.id

    # Account selection
    if list_id.startswith("acct:"):
        account_id = int(list_id.split(":")[1])
        db = bot.SessionLocal()
        try:
            account = (
                db.query(Account)
                .filter(Account.id == account_id, Account.user_id == user_id)
                .first()
            )
        finally:
            db.close()

        if account:
            await bot._confirm_with_account(
                phone,
                phone_hash,
                account,
                session.get("data", {}).get("parsed", {}),
                session,
                user_id,
            )
        return

    # Card selection
    if list_id.startswith("card:"):
        card_id = int(list_id.split(":")[1])
        db = bot.SessionLocal()
        try:
            card = db.query(Card).filter(Card.id == card_id, Card.user_id == user_id).first()
        finally:
            db.close()

        if card:
            await bot._confirm_with_card(
                phone,
                phone_hash,
                card,
                session.get("data", {}).get("parsed", {}),
                session,
                user_id,
            )
        return

    await bot.send_text(phone, "🤔 No entendí. Escribí *ayuda* para ver los comandos.")


async def _handle_installment_number(
    phone: str, phone_hash: str, text: str, session: dict, user_id: int
) -> None:
    """Handle numeric input for installment count."""
    bot = bot_module()
    try:
        count = int(text.strip())
        if count < 2 or count > 60:
            raise ValueError
    except ValueError:
        await bot.send_text(phone, "❌ Escribí un número entre 2 y 60.")
        return

    await bot._set_installments(phone, phone_hash, count, session, user_id)


async def _set_installments(
    phone: str, phone_hash: str, count: int, session: dict, user_id: int
) -> None:
    """Set installments and show confirmation."""
    bot = bot_module()
    data = session.get("data", {})
    parsed = data.get("parsed", {})

    session["data"]["installment_total"] = count
    session["data"]["installment_group_id"] = str(uuid.uuid4())

    total = parsed.get("amount", 0)
    per_installment = round(total / count, 2)

    db = bot.SessionLocal()
    try:
        predicted_category_id = data.get("predicted_category_id")
        cat_levels = bot._build_cat_levels(predicted_category_id, db)
    finally:
        db.close()

    installment_info = (
        f"📋 {count} cuotas de {bot._format_amount(per_installment, parsed.get('currency', 'ARS'))}"
    )
    confirm_text = bot._confirm_text_wa(
        parsed, data.get("payment_label", ""), cat_levels, installment_info
    )
    await bot.send_text(phone, confirm_text)
    session["state"] = "WAITING_CONFIRM"
