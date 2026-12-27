"""WhatsApp Cloud API client helpers and configuration."""

import os

from app.whatsapp.runtime import bot_module, logger

# WhatsApp API config
WHATSAPP_TOKEN = os.getenv("WHATSAPP_TOKEN", "")
WHATSAPP_PHONE_ID = os.getenv("WHATSAPP_PHONE_ID", "")
WHATSAPP_API_URL = f"https://graph.facebook.com/v21.0/{WHATSAPP_PHONE_ID}/messages"


async def send_text(phone: str, text: str) -> dict:
    """Send a text message via WhatsApp Cloud API."""
    async with bot_module().httpx.AsyncClient() as client:
        resp = await client.post(
            WHATSAPP_API_URL,
            headers={
                "Authorization": f"Bearer {WHATSAPP_TOKEN}",
                "Content-Type": "application/json",
            },
            json={
                "messaging_product": "whatsapp",
                "recipient_type": "individual",
                "to": phone,
                "type": "text",
                "text": {"preview_url": False, "body": text},
            },
        )
        data = resp.json()
        if resp.status_code != 200:
            logger.error("[WA] send_text error: %s", data)
        return data


async def send_reply_buttons(phone: str, body_text: str, buttons: list[dict]) -> dict:
    """Send interactive reply buttons (max 3 buttons).

    Each button: {"id": str, "title": str}
    """
    async with bot_module().httpx.AsyncClient() as client:
        resp = await client.post(
            WHATSAPP_API_URL,
            headers={
                "Authorization": f"Bearer {WHATSAPP_TOKEN}",
                "Content-Type": "application/json",
            },
            json={
                "messaging_product": "whatsapp",
                "recipient_type": "individual",
                "to": phone,
                "type": "interactive",
                "interactive": {
                    "type": "button",
                    "body": {"text": body_text},
                    "action": {
                        "buttons": [
                            {
                                "type": "reply",
                                "reply": {"id": b["id"], "title": b["title"]},
                            }
                            for b in buttons[:3]
                        ]
                    },
                },
            },
        )
        data = resp.json()
        if resp.status_code != 200:
            logger.error("[WA] send_reply_buttons error: %s", data)
        return data


async def send_list_message(
    phone: str, body_text: str, button_text: str, sections: list[dict]
) -> dict:
    """Send an interactive list message.

    Each section: {"title": str, "rows": [{"id": str, "title": str, "description": str}]}
    """
    async with bot_module().httpx.AsyncClient() as client:
        resp = await client.post(
            WHATSAPP_API_URL,
            headers={
                "Authorization": f"Bearer {WHATSAPP_TOKEN}",
                "Content-Type": "application/json",
            },
            json={
                "messaging_product": "whatsapp",
                "recipient_type": "individual",
                "to": phone,
                "type": "interactive",
                "interactive": {
                    "type": "list",
                    "body": {"text": body_text},
                    "action": {
                        "button": button_text,
                        "sections": sections,
                    },
                },
            },
        )
        data = resp.json()
        if resp.status_code != 200:
            logger.error("[WA] send_list_message error: %s", data)
        return data


async def mark_as_read(message_id: str) -> None:
    """Mark a message as read (best-effort, non-critical)."""
    try:
        async with bot_module().httpx.AsyncClient() as client:
            await client.post(
                WHATSAPP_API_URL,
                headers={
                    "Authorization": f"Bearer {WHATSAPP_TOKEN}",
                    "Content-Type": "application/json",
                },
                json={
                    "messaging_product": "whatsapp",
                    "status": "read",
                    "message_id": message_id,
                },
            )
    except Exception as e:
        logger.warning("[WA] mark_as_read failed (non-critical): %s", e)
