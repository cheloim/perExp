"""WhatsApp markdown formatting for confirmations and saved receipts."""

from datetime import datetime

from app.telegram.constants import BUE
from app.whatsapp.runtime import bot_module


def _wa_bold(text: str) -> str:
    return f"*{text}*"


def _wa_italic(text: str) -> str:
    return f"_{text}_"


def _confirm_text_wa(
    parsed: dict, payment_label: str, cat_levels: list[str], installment_info: str = ""
) -> str:
    """Build confirmation message in WhatsApp markdown format."""
    bot = bot_module()
    desc = parsed.get("description", "")
    amount = parsed.get("amount", 0)
    currency = parsed.get("currency", "ARS")
    date_str = parsed.get("date", datetime.now(BUE).date().strftime("%Y-%m-%d"))

    lines = [
        _wa_bold(desc),
        f"💰 {bot._format_amount(amount, currency)}",
        f"📅 {bot._format_date_es(date_str)}",
        f"💳 {payment_label}",
    ]
    if installment_info:
        lines.append(installment_info)
    if cat_levels:
        cat_tree = ""
        indents = ["", "  └ ", "      └ "]
        for i, name in enumerate(cat_levels):
            indent = indents[i] if i < len(indents) else indents[-1]
            cat_tree += f"{indent}{bot._cat_emoji(name)} {name}\n"
        lines.append(cat_tree.strip())
    lines.append("")
    lines.append("¿Lo guardamos? (responde *sí* o *no*)")
    return "\n".join(lines)


def _saved_text_wa(expense, payment_label: str) -> str:
    """Build 'expense saved' message in WhatsApp markdown format."""
    bot = bot_module()
    desc = expense.description or ""
    amount = expense.amount or 0
    currency = expense.currency or "ARS"
    date_str = expense.date.strftime("%d/%m/%Y") if expense.date else ""

    lines = [
        "✅ *Gasto guardado*",
        "",
        f"🛒 {_wa_bold(desc)}",
        f"💰 {bot._format_amount(amount, currency)}",
        f"📅 {date_str}",
        f"💳 {payment_label}",
    ]
    return "\n".join(lines)
