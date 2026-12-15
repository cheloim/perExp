"""UX contracts for the Telegram bot: commands, saved cards and undo windows."""

import asyncio
from datetime import date, datetime, timedelta
from types import SimpleNamespace

from telegram import InlineKeyboardMarkup
from telegram.ext import (
    Application,
    CallbackQueryHandler,
    CommandHandler,
    ConversationHandler,
    MessageHandler,
)

from app import telegram_bot
from app.models import Expense
from app.services.bot_reports import PeriodSummaryReport
from app.telegram import auth as telegram_auth
from app.telegram.app import (
    COMMAND_HANDLERS,
    CONVERSATION_COMMANDS,
    build_conversation_handler,
    build_standalone_handlers,
    register_handlers,
)
from app.telegram.constants import (
    WAITING_EDIT_CONFIRM,
    WAITING_EDIT_FIELD,
    WAITING_EDIT_VALUE,
)
from app.telegram.contracts import (
    ASSISTANT_NAME,
    COMMANDS,
    PRODUCT_NAME,
    help_text,
    linked_reply_keyboard,
    menu_action,
    menu_commands,
    saved_expense_keyboard,
)
from app.telegram.edit_handlers import (
    _is_within_undo_window,
    handle_edit_confirm,
    handle_edit_field,
    handle_edit_quick,
    handle_edit_value,
)
from app.telegram.report_handlers import _format_period_report
from app.telegram.text_handlers import handle_unsupported_message


def test_every_published_command_has_a_handler():
    published = {spec.name for spec in COMMANDS}

    assert published == set(COMMAND_HANDLERS) | CONVERSATION_COMMANDS


def test_menu_and_help_do_not_advertise_inversiones():
    names = {spec.name for spec in menu_commands()}
    text = help_text()

    assert "inversiones" not in names
    assert "/inversiones" not in text
    assert "cancelar" in names
    assert "/cancelar" in text


def test_help_uses_the_agreed_identity_and_no_markdown_asterisks():
    text = help_text()

    assert PRODUCT_NAME == "Oikonomia"
    assert ASSISTANT_NAME == "Niko"
    assert "Oikonomia" in text
    assert "Niko" in text
    assert "*Niko" not in text
    assert "NikoFin" not in text


def test_persistent_keyboard_has_the_shortcuts_and_maps_them_to_actions():
    keyboard = linked_reply_keyboard("https://platform.oikonomia.ar")
    labels = [button.text for row in keyboard.keyboard for button in row]

    assert labels == ["➕ Gasto", "📊 Resumen", "📅 Cuotas", "📱 Abrir Oikonomia"]
    assert menu_action("📊 Resumen") == "resumen"
    assert menu_action("📅 Cuotas") == "cuotas"
    assert menu_action("farmacity 3200") is None


def test_saved_expense_keyboard_offers_edit_and_undo():
    keyboard = saved_expense_keyboard(99)

    assert isinstance(keyboard, InlineKeyboardMarkup)
    callbacks = [button.callback_data for row in keyboard.inline_keyboard for button in row]
    assert "quickedit:99" in callbacks
    assert "undo:99" in callbacks


def test_standalone_handlers_register_cancelar_without_owning_quickedit():
    handlers = build_standalone_handlers()

    callbacks = [
        handler.pattern.pattern for handler in handlers if isinstance(handler, CallbackQueryHandler)
    ]
    commands = {
        command
        for handler in handlers
        if isinstance(handler, CommandHandler)
        for command in handler.commands
    }

    assert r"^quickedit:" not in callbacks
    assert r"^undo:" in callbacks
    assert "cancelar" in commands


def test_handlers_share_one_group_with_the_conversation_first():
    app = Application.builder().token("123456:test-token").build()

    register_handlers(app)

    assert list(app.handlers) == [0]
    group = app.handlers[0]
    assert isinstance(group[0], ConversationHandler)
    assert isinstance(group[-1], MessageHandler)
    assert group[-1].callback is handle_unsupported_message


def test_conversation_entry_points_start_quickedit_and_keep_efield():
    handler = build_conversation_handler()
    entry_patterns = [
        item.pattern.pattern
        for item in handler.entry_points
        if isinstance(item, CallbackQueryHandler)
    ]
    field_patterns = [
        item.pattern.pattern
        for item in handler.states[WAITING_EDIT_FIELD]
        if isinstance(item, CallbackQueryHandler)
    ]

    assert r"^quickedit:" in entry_patterns
    assert r"^efield:" in field_patterns


def test_saved_card_edit_flow_updates_the_expense(db, test_user, monkeypatch):
    from app.models import Expense

    monkeypatch.setattr(telegram_bot, "SessionLocal", lambda: db)
    monkeypatch.setattr(telegram_bot, "_get_user_by_chat_id", lambda _chat_id: test_user)
    monkeypatch.setattr(db, "close", lambda: None)

    expense = Expense(
        date=date(2026, 12, 14),
        description="Café Tortoni",
        amount=3200.0,
        currency="ARS",
        user_id=test_user.id,
        created_at=datetime.utcnow(),
        is_income=False,
    )
    db.add(expense)
    db.flush()

    context = SimpleNamespace(user_data={})

    quick = _Query(f"quickedit:{expense.id}")
    state = asyncio.run(handle_edit_quick(_update(query=quick), context))
    assert state == WAITING_EDIT_FIELD

    field = _Query("efield:amount")
    state = asyncio.run(handle_edit_field(_update(query=field), context))
    assert state == WAITING_EDIT_VALUE

    message = _Message()
    message.text = "5000"
    state = asyncio.run(handle_edit_value(_update(message=message), context))
    assert state == WAITING_EDIT_CONFIRM
    assert "Monto:" in message.replies[-1]

    confirm = _Query("econf:yes")
    state = asyncio.run(handle_edit_confirm(_update(query=confirm), context))
    assert state == ConversationHandler.END

    db.expire_all()
    assert db.query(Expense).filter(Expense.id == expense.id).first().amount == 5000.0


def test_saved_text_escapes_the_description():
    expense = _expense(description="<script>alert(1)</script>")

    text = telegram_bot._saved_text(expense)

    assert "<script>" not in text
    assert "&lt;script&gt;" in text


def test_undo_window_uses_total_seconds_not_the_seconds_field():
    old = _expense(
        description="Viejo",
        created_at=datetime.utcnow() - timedelta(hours=24, seconds=10),
    )
    recent = _expense(
        description="Reciente",
        created_at=datetime.utcnow() - timedelta(seconds=10),
    )

    assert _is_within_undo_window(old) is False
    assert _is_within_undo_window(recent) is True


def test_group_chat_cannot_consume_a_linking_key(monkeypatch):
    message = _Message()
    update = SimpleNamespace(
        message=message,
        effective_chat=SimpleNamespace(id=-100123, type="group"),
        effective_user=SimpleNamespace(full_name="Test User"),
    )
    context = SimpleNamespace(args=None, user_data={})

    def _must_not_touch_the_database():
        raise AssertionError("a group chat must be rejected before looking up the key")

    monkeypatch.setattr(telegram_bot, "SessionLocal", _must_not_touch_the_database)

    result = asyncio.run(telegram_auth.handle_auth(update, context))

    assert result == ConversationHandler.END
    assert message.replies
    assert "privado" in message.replies[-1].lower()


def test_period_report_names_the_balance_instead_of_an_ambiguous_net():
    report = PeriodSummaryReport(
        label="Septiembre 2026",
        total=50000,
        income=100000,
        net=-50000,
        total_by_currency={"ARS": 50000},
        income_by_currency={"ARS": 100000},
        top_categories=[],
        expenses=[],
        count=1,
    )

    text = _format_period_report(report)

    assert "Gasto neto:" in text
    assert "Neto:" not in text
    assert "U$S" not in text


def _expense(*, description: str, created_at: datetime | None = None) -> Expense:
    expense = Expense(
        id=1,
        date=date(2026, 7, 12),
        description=description,
        amount=3200.0,
        currency="ARS",
        created_at=created_at or datetime.utcnow(),
    )
    expense._cat_levels = ["Café y snacks"]
    expense._tags = []
    return expense


class _Message:
    def __init__(self):
        self.replies = []
        self.text = ""

    async def reply_text(self, text, **_kwargs):
        self.replies.append(text)


class _Query:
    def __init__(self, data: str):
        self.data = data
        self.edits = []

    async def answer(self, *_args, **_kwargs):
        return None

    async def edit_message_text(self, text, **_kwargs):
        self.edits.append(text)


def _update(*, query: _Query | None = None, message: _Message | None = None):
    return SimpleNamespace(
        callback_query=query,
        message=message,
        effective_chat=SimpleNamespace(id=123456, type="private"),
        effective_user=SimpleNamespace(full_name="Test User"),
    )
