"""Account and card creation handlers for the WhatsApp bot."""

from app.models import Account, Card
from app.services.encryption import compute_hmac
from app.telegram.runtime import bot_module as telegram_bot_module
from app.whatsapp.runtime import bot_module


async def _handle_account_create_name(
    phone: str, phone_hash: str, text: str, session: dict, user_id: int
) -> None:
    """Handle account name input for creation."""
    bot = bot_module()
    name = text.strip()
    if len(name) < 2:
        await bot.send_text(phone, "❌ El nombre debe tener al menos 2 caracteres.")
        return

    # Determine type from name
    lower = name.lower()
    if "mercadopago" in lower or "mercado pago" in lower or "mp" in lower:
        acct_type = "mercadopago"
    elif "efectivo" in lower or "cash" in lower:
        acct_type = "efectivo"
    elif "caja" in lower and "ahorro" in lower:
        acct_type = "caja_ahorro"
    elif "corriente" in lower:
        acct_type = "cuenta_corriente"
    else:
        acct_type = "cuenta_corriente"

    db = bot.SessionLocal()
    try:
        account = Account(name=name, type=acct_type, user_id=user_id)
        db.add(account)
        db.commit()
        db.refresh(account)
        session["data"]["account_id"] = account.id
        session["data"]["payment_label"] = account.name
    finally:
        db.close()

    await bot._confirm_with_account(
        phone,
        phone_hash,
        account,
        session.get("data", {}).get("parsed", {}),
        session,
        user_id,
    )


async def _handle_card_create_name(
    phone: str, phone_hash: str, text: str, session: dict, user_id: int
) -> None:
    """Handle card name input for creation."""
    bot = bot_module()
    # Extract card info using LLM. Resolve through Telegram's runtime module so
    # patches on its historical compatibility entrypoint keep applying.
    info = telegram_bot_module()._extract_card_info(text, "credito")
    card_name = info.get("card_name", text.strip())
    bank = info.get("bank", "")

    # Check for duplicates
    db = bot.SessionLocal()
    try:
        existing = (
            db.query(Card)
            .filter(
                Card.user_id == user_id,
                Card.card_name_hmac == compute_hmac(card_name.lower()),
                Card.bank_hmac == compute_hmac(bank.lower()),
            )
            .first()
        )

        if existing:
            await bot._confirm_with_card(
                phone,
                phone_hash,
                existing,
                session.get("data", {}).get("parsed", {}),
                session,
                user_id,
            )
            return

        # Create card
        card = Card(
            card_name=card_name,
            card_name_hmac=compute_hmac(card_name.lower()),
            bank=bank,
            bank_hmac=compute_hmac(bank.lower()),
            card_type="credito",
            user_id=user_id,
        )
        db.add(card)
        db.commit()
        db.refresh(card)

        await bot._confirm_with_card(
            phone,
            phone_hash,
            card,
            session.get("data", {}).get("parsed", {}),
            session,
            user_id,
        )
    finally:
        db.close()
