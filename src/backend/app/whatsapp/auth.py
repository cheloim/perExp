"""WhatsApp key authentication handler."""

from app.models import User
from app.whatsapp.runtime import bot_module


async def _handle_auth(phone: str, phone_hash: str, text: str, session: dict, user: User) -> None:
    """Handle WhatsApp key authentication."""
    bot = bot_module()
    key = text.strip()
    db = bot.SessionLocal()
    try:
        auth_user = db.query(User).filter(User.whatsapp_key == key).first()
        if not auth_user:
            await bot.send_text(phone, "❌ Código inválido. Verificá e intentá de nuevo.")
            return

        # Link phone to user
        auth_user.whatsapp_phone = phone
        auth_user.whatsapp_phone_hash = phone_hash
        auth_user.whatsapp_key = None  # Invalidate key
        db.commit()

        session["user_id"] = auth_user.id
        session["state"] = None

        await bot.send_text(
            phone,
            f"🎉 ¡Listo, *{auth_user.full_name}*! Tu cuenta está conectada.\n\n"
            "Mandame un gasto como le dirías a un amigo:\n"
            '• "gasté 1500 en farmacity"\n'
            '• "uber 3200 ayer"\n'
            '• "Netflix U$S 5"\n\n'
            "Escribí *ayuda* para ver los comandos disponibles.",
        )
    finally:
        db.close()
