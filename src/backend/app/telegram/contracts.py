"""Single source of truth for the bot's user-facing contract.

The command menu, /ayuda and the saved-expense keyboards are built from this
module. Handlers still live in their domain modules; ``app.py`` maps command
names to callables and a test enforces that every published command has one.
"""

from dataclasses import dataclass

from telegram import (
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    KeyboardButton,
    ReplyKeyboardMarkup,
    WebAppInfo,
)

PRODUCT_NAME = "Oikonomia"
ASSISTANT_NAME = "Niko"
BOT_HANDLE = "@NikoFin_bot"


@dataclass(frozen=True)
class BotCommandSpec:
    name: str
    description: str
    group: str
    conversation_entry: bool = False


# Published commands. If it is not here, it is not in the menu or in /ayuda.
COMMANDS: tuple[BotCommandSpec, ...] = (
    BotCommandSpec("start", "Iniciar o reconectar tu cuenta", "Cuenta", conversation_entry=True),
    BotCommandSpec("gastos", "Ver gastos del mes", "Consultar"),
    BotCommandSpec("presupuesto", "Ver presupuestos", "Consultar"),
    BotCommandSpec("editar", "Editar un gasto reciente", "Corregir", conversation_entry=True),
    BotCommandSpec("deshacer", "Deshacer el último gasto guardado", "Corregir"),
    BotCommandSpec("suscripciones", "Ver suscripciones recurrentes", "Consultar"),
    BotCommandSpec("cuotas", "Ver cuotas pendientes", "Consultar"),
    BotCommandSpec("cancelar", "Cancelar la operación en curso", "Cuenta"),
    BotCommandSpec("ayuda", "Ver ayuda y comandos", "Cuenta"),
)

_COMMAND_BY_NAME = {spec.name: spec for spec in COMMANDS}


def menu_commands() -> list[BotCommandSpec]:
    """The commands Telegram shows in the blue menu, in display order."""
    return list(COMMANDS)


def _command_lines(group: str) -> str:
    return "\n".join(
        f"/{spec.name} — {spec.description}" for spec in COMMANDS if spec.group == group
    )


def help_text() -> str:
    """A compact help card organised by intent, not by command name."""
    return (
        f"👋 Soy <b>{ASSISTANT_NAME}</b>, el asistente de <b>{PRODUCT_NAME}</b>.\n\n"
        f"📝 <b>Cargar</b>\n"
        "Mandame el gasto como se lo dirías a un amigo. También acepto audios, "
        "fotos del comprobante y notificaciones del banco.\n"
        'Ej.: <i>"farmacity 3200"</i> · <i>"uber 1800 ayer"</i> · '
        '<i>"Netflix U$S 5"</i>\n\n'
        f"📊 <b>Consultar</b>\n{_command_lines('Consultar')}\n\n"
        f"✏️ <b>Corregir</b>\n{_command_lines('Corregir')}\n\n"
        f"⚙️ <b>Cuenta</b>\n{_command_lines('Cuenta')}\n\n"
        "Los comandos también están en el menú de Telegram."
    )


def saved_expense_keyboard(expense_id: int) -> InlineKeyboardMarkup:
    """The two actions that close the loop on every saved expense."""
    return InlineKeyboardMarkup(
        [
            [
                InlineKeyboardButton(
                    "✏️ Editar",
                    callback_data=f"quickedit:{expense_id}",
                    style="primary",
                ),
                InlineKeyboardButton(
                    "↩️ Deshacer",
                    callback_data=f"undo:{expense_id}",
                ),
            ]
        ]
    )


def saved_batch_keyboard(frontend_url: str = "") -> InlineKeyboardMarkup:
    """Batch actions: see the list or undo the whole batch."""
    rows = []
    if frontend_url:
        rows.append(
            [
                InlineKeyboardButton(
                    "📊 Ver gastos",
                    url=f"{frontend_url.rstrip('/')}/expenses",
                )
            ]
        )
    rows.append(
        [
            InlineKeyboardButton(
                "↩️ Deshacer todo",
                callback_data="undobatch:last",
            )
        ]
    )
    return InlineKeyboardMarkup(rows)


def linked_reply_keyboard(frontend_url: str = "") -> ReplyKeyboardMarkup:
    """Persistent shortcuts offered once the account is linked."""
    rows = [
        [KeyboardButton("➕ Gasto"), KeyboardButton("📊 Resumen")],
        [KeyboardButton("📅 Cuotas")],
    ]
    if frontend_url:
        rows[1].append(
            KeyboardButton(
                "📱 Abrir Oikonomia",
                web_app=WebAppInfo(url=frontend_url),
            )
        )
    return ReplyKeyboardMarkup(rows, resize_keyboard=True)


_MENU_ACTIONS = {
    "➕ gasto": "gasto",
    "gasto": "gasto",
    "📊 resumen": "resumen",
    "resumen": "resumen",
    "📅 cuotas": "cuotas",
    "cuotas": "cuotas",
}


def menu_action(text: str) -> str | None:
    """Map a persistent-keyboard label (trimmed and case-insensitive) to an action."""
    return _MENU_ACTIONS.get((text or "").strip().lower())


def command_spec(name: str) -> BotCommandSpec | None:
    return _COMMAND_BY_NAME.get(name)
