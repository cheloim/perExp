import asyncio
from datetime import date
from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from app import telegram_bot
from app.services.capture import ExpenseDraft, ExpenseImageResult
from app.telegram.parsing import ResolvedPaymentMethod


class FakeTelegramFile:
    def __init__(self, data=b"image-bytes"):
        self.data = data

    async def download_as_bytearray(self):
        return bytearray(self.data)


class FakeMedia:
    def __init__(self, mime_type="image/jpeg", file_size=11, data=b"image-bytes"):
        self.mime_type = mime_type
        self.file_size = file_size
        self._file = FakeTelegramFile(data)

    async def get_file(self):
        return self._file


class FakeMessage:
    def __init__(self, *, photo=None, document=None, caption=None):
        self.photo = photo or []
        self.document = document
        self.caption = caption
        self.replies = []
        self.reply_markups = []

    async def reply_text(self, text, **kwargs):
        self.replies.append(text)
        self.reply_markups.append(kwargs.get("reply_markup"))


@pytest.fixture
def fake_photo_update(monkeypatch):
    media = FakeMedia()
    message = FakeMessage(photo=[media], caption="Compra del super")
    update = SimpleNamespace(
        message=message,
        effective_chat=SimpleNamespace(id=987),
        effective_user=SimpleNamespace(full_name="Test User"),
    )
    monkeypatch.setattr(telegram_bot, "_get_user_by_chat_id", lambda _: SimpleNamespace(id=42))
    monkeypatch.setattr(telegram_bot, "check_rate_limit", lambda *_: (True, 0), raising=False)
    return update


@pytest.fixture
def fake_context():
    return SimpleNamespace(user_data={})


@pytest.fixture(autouse=True)
def _stub_payment_resolution(monkeypatch):
    monkeypatch.setattr(
        telegram_bot,
        "_resolve_payment_method",
        lambda *args, **kwargs: ResolvedPaymentMethod(),
    )


def test_valid_image_saves_directly_without_confirmation(
    monkeypatch, fake_photo_update, fake_context, caplog
):
    caplog.set_level("INFO")
    extract = Mock(
        return_value=ExpenseImageResult(
            status="ok",
            drafts=[
                ExpenseDraft(
                    amount=15200,
                    currency="ARS",
                    description="Supermercado Coto",
                    date=date(2026, 10, 29),
                    confidence="high",
                    source_type="bank_notification",
                    card_hint="Visa ****4521",
                ),
            ],
            reason=None,
            message="Detecté un total.",
        )
    )
    monkeypatch.setattr(telegram_bot, "extract_expense_from_image", extract)
    monkeypatch.setattr(telegram_bot, "SessionLocal", lambda: SimpleNamespace(close=lambda: None))
    monkeypatch.setattr(
        telegram_bot,
        "_instant_categorize",
        lambda *_: (7, [SimpleNamespace(id=7, name="Alimentos")]),
    )
    saved = {}

    def fake_save(parsed, **kwargs):
        saved.update(parsed=parsed, kwargs=kwargs)
        return SimpleNamespace(
            id=99,
            amount=15200,
            currency="ARS",
            description="Supermercado Coto",
            category_id=7,
        )

    monkeypatch.setattr(telegram_bot, "_save_expense", fake_save)
    monkeypatch.setattr(telegram_bot, "_quick_saved_text", lambda *_: "✅ Guardado")

    asyncio.run(telegram_bot.handle_expense_image(fake_photo_update, fake_context))

    assert saved["parsed"]["amount"] == 15200
    assert saved["parsed"]["description"] == "Supermercado Coto"
    assert saved["kwargs"]["predicted_category_id"] == 7
    assert fake_photo_update.message.replies[-1] == "✅ Guardado"
    buttons = fake_photo_update.message.reply_markups[-1].inline_keyboard
    assert len(buttons) == 1
    assert len(buttons[0]) == 2
    assert buttons[0][0].callback_data == "quickedit:99"
    assert buttons[0][1].callback_data == "undo:99"
    extract.assert_called_once_with(
        b"image-bytes",
        mime_type="image/jpeg",
        hint="Compra del super",
        api_key_env="MESSAGES_BOT_LLM_API_KEY",
    )
    assert "pending_expense_image" not in fake_context.user_data
    assert "4521" not in fake_photo_update.message.replies[-1]
    assert "15200" not in caplog.text
    assert "Supermercado Coto" not in caplog.text


def test_image_with_card_hint_assigns_the_resolved_payment_method(
    monkeypatch, fake_photo_update, fake_context
):
    extract = Mock(
        return_value=ExpenseImageResult(
            status="ok",
            drafts=[
                ExpenseDraft(
                    amount=15200,
                    currency="ARS",
                    description="Supermercado Coto",
                    date=date(2026, 10, 29),
                    confidence="high",
                    source_type="bank_notification",
                    card_hint="Visa Galicia",
                ),
            ],
            reason=None,
            message="Detecté un total.",
        )
    )
    monkeypatch.setattr(telegram_bot, "extract_expense_from_image", extract)
    monkeypatch.setattr(telegram_bot, "SessionLocal", lambda: SimpleNamespace(close=lambda: None))
    monkeypatch.setattr(
        telegram_bot,
        "_instant_categorize",
        lambda *_: (7, [SimpleNamespace(id=7, name="Alimentos")]),
    )
    resolver = Mock(
        return_value=ResolvedPaymentMethod(card_id=5, tag_ids=(9,), label="Galicia Visa")
    )
    monkeypatch.setattr(telegram_bot, "_resolve_payment_method", resolver)
    saved = {}

    def fake_save(parsed, **kwargs):
        saved.update(parsed=parsed, kwargs=kwargs)
        return SimpleNamespace(
            id=99,
            amount=15200,
            currency="ARS",
            description="Supermercado Coto",
            category_id=7,
        )

    monkeypatch.setattr(telegram_bot, "_save_expense", fake_save)
    monkeypatch.setattr(telegram_bot, "_quick_saved_text", lambda *_: "✅ Guardado")

    asyncio.run(telegram_bot.handle_expense_image(fake_photo_update, fake_context))

    assert saved["kwargs"]["card_id"] == 5
    assert saved["kwargs"]["account_id"] is None
    assert saved["kwargs"]["tag_ids"] == [9]
    assert saved["kwargs"]["payment_tag_name"] is None
    resolver.assert_called_once()
    assert resolver.call_args.kwargs["text"] == "Visa Galicia"
    assert resolver.call_args.kwargs["card_name"] == "Visa"
    assert resolver.call_args.kwargs["bank"] == "Galicia"


def test_image_card_hint_is_sanitized_before_resolution(
    monkeypatch, fake_photo_update, fake_context
):
    extract = Mock(
        return_value=ExpenseImageResult(
            status="ok",
            drafts=[
                ExpenseDraft(
                    amount=15200,
                    currency="ARS",
                    description="Supermercado Coto",
                    date=date(2026, 10, 29),
                    confidence="high",
                    source_type="bank_notification",
                    card_hint="Visa ****4521",
                ),
            ],
            reason=None,
            message="Detecté un total.",
        )
    )
    monkeypatch.setattr(telegram_bot, "extract_expense_from_image", extract)
    monkeypatch.setattr(telegram_bot, "SessionLocal", lambda: SimpleNamespace(close=lambda: None))
    monkeypatch.setattr(telegram_bot, "_instant_categorize", lambda *_: (None, []))
    resolver = Mock(return_value=ResolvedPaymentMethod())
    monkeypatch.setattr(telegram_bot, "_resolve_payment_method", resolver)

    def fake_save(parsed, **_kwargs):
        return SimpleNamespace(
            id=99,
            amount=15200,
            currency="ARS",
            description="Supermercado Coto",
            category_id=None,
        )

    monkeypatch.setattr(telegram_bot, "_save_expense", fake_save)
    monkeypatch.setattr(telegram_bot, "_quick_saved_text", lambda *_: "✅ Guardado")

    asyncio.run(telegram_bot.handle_expense_image(fake_photo_update, fake_context))

    resolver.assert_called_once()
    assert resolver.call_args.kwargs["text"] == "Visa"
    assert "4521" not in resolver.call_args.kwargs["text"]


def test_image_batch_with_different_payment_methods_does_not_show_one_label(
    monkeypatch, fake_photo_update, fake_context
):
    extract = Mock(
        return_value=ExpenseImageResult(
            status="ok",
            drafts=[
                ExpenseDraft(
                    amount=100,
                    description="Comercio A",
                    date=date(2026, 10, 29),
                    source_type="statement",
                    card_hint="Visa Galicia",
                ),
                ExpenseDraft(
                    amount=200,
                    description="Comercio B",
                    date=date(2026, 10, 29),
                    source_type="statement",
                    card_hint="Mastercard Santander",
                ),
            ],
            message="Detecté 2 gastos.",
        )
    )
    monkeypatch.setattr(telegram_bot, "extract_expense_from_image", extract)
    monkeypatch.setattr(telegram_bot, "SessionLocal", lambda: SimpleNamespace(close=lambda: None))
    monkeypatch.setattr(telegram_bot, "_instant_categorize", lambda *_: (None, []))
    resolver = Mock(
        side_effect=[
            ResolvedPaymentMethod(tag_ids=(9,), label="Galicia Visa"),
            ResolvedPaymentMethod(tag_ids=(10,), label="Santander Mastercard"),
        ]
    )
    monkeypatch.setattr(telegram_bot, "_resolve_payment_method", resolver)
    saved_kwargs = []
    ids = iter([201, 202])

    def fake_save(parsed, **kwargs):
        saved_kwargs.append(kwargs)
        return SimpleNamespace(
            id=next(ids),
            amount=parsed["amount"],
            currency=parsed["currency"],
            description=parsed["description"],
            date=date(2026, 10, 29),
            installment_total=None,
            installment_number=None,
        )

    monkeypatch.setattr(telegram_bot, "_save_expense", fake_save)

    asyncio.run(telegram_bot.handle_expense_image(fake_photo_update, fake_context))

    assert [kwargs["tag_ids"] for kwargs in saved_kwargs] == [[9], [10]]
    assert "💳" not in fake_photo_update.message.replies[-1]


def test_rejected_image_is_not_stored(monkeypatch, fake_photo_update, fake_context):
    monkeypatch.setattr(
        telegram_bot,
        "extract_expense_from_image",
        lambda *_args, **_kwargs: ExpenseImageResult(
            status="rejected",
            drafts=[],
            reason="not_an_expense",
            message="Parece un ingreso, no un gasto.",
        ),
    )

    asyncio.run(telegram_bot.handle_expense_image(fake_photo_update, fake_context))

    assert "ingreso" in fake_photo_update.message.replies[-1]
    assert "pending_expense_image" not in fake_context.user_data


@pytest.mark.parametrize(
    ("mime_type", "expected"),
    [("image/heic", "HEIC no está disponible"), ("image/jpeg", "supera el límite de 8 MB")],
)
def test_unsupported_or_oversized_document_is_rejected_before_extraction(
    monkeypatch, mime_type, expected
):
    media = FakeMedia(mime_type=mime_type, file_size=20)
    update = SimpleNamespace(
        message=FakeMessage(document=media),
        effective_chat=SimpleNamespace(id=987),
        effective_user=SimpleNamespace(full_name="Test User"),
    )
    context = SimpleNamespace(user_data={})
    monkeypatch.setattr(telegram_bot, "_get_user_by_chat_id", lambda _: SimpleNamespace(id=42))
    monkeypatch.setattr(telegram_bot, "check_rate_limit", lambda *_: (True, 0))
    monkeypatch.setattr(telegram_bot, "extract_expense_from_image", Mock())
    monkeypatch.setattr(telegram_bot, "MAX_IMAGE_BYTES", 10)

    asyncio.run(telegram_bot.handle_expense_image(update, context))

    assert expected in update.message.replies[-1]
    telegram_bot.extract_expense_from_image.assert_not_called()


def test_rate_limited_image_is_not_downloaded(monkeypatch, fake_photo_update, fake_context):
    media = fake_photo_update.message.photo[-1]
    monkeypatch.setattr(telegram_bot, "check_rate_limit", lambda *_: (False, 30))
    monkeypatch.setattr(telegram_bot, "extract_expense_from_image", Mock())
    download = Mock(wraps=media.get_file)
    monkeypatch.setattr(media, "get_file", download)

    asyncio.run(telegram_bot.handle_expense_image(fake_photo_update, fake_context))

    assert "límite de capturas" in fake_photo_update.message.replies[-1]
    download.assert_not_called()
    telegram_bot.extract_expense_from_image.assert_not_called()


def test_missing_file_size_rejects_downloaded_payload_over_8_mb(
    monkeypatch, fake_photo_update, fake_context
):
    media = fake_photo_update.message.photo[-1]
    media.file_size = None
    media._file.data = b"x" * (telegram_bot.MAX_IMAGE_BYTES + 1)
    extractor = Mock()
    monkeypatch.setattr(telegram_bot, "extract_expense_from_image", extractor)

    asyncio.run(telegram_bot.handle_expense_image(fake_photo_update, fake_context))

    assert "supera el límite de 8 MB" in fake_photo_update.message.replies[-1]
    extractor.assert_not_called()


def test_missing_file_size_processes_small_downloaded_payload(
    monkeypatch, fake_photo_update, fake_context
):
    media = fake_photo_update.message.photo[-1]
    media.file_size = None
    media._file.data = b"small-image"
    extractor = Mock(
        return_value=ExpenseImageResult(
            status="ok",
            drafts=[
                ExpenseDraft(
                    amount=800,
                    currency="ARS",
                    description="Kiosco",
                    date=date(2026, 10, 29),
                    confidence="high",
                    source_type="paper_receipt",
                ),
            ],
            reason=None,
            message="Detecté un total.",
        )
    )
    monkeypatch.setattr(telegram_bot, "extract_expense_from_image", extractor)
    monkeypatch.setattr(telegram_bot, "SessionLocal", lambda: SimpleNamespace(close=lambda: None))
    monkeypatch.setattr(telegram_bot, "_instant_categorize", lambda *_: (None, []))
    saved = []

    def fake_save(parsed, **_kwargs):
        saved.append(parsed)
        return SimpleNamespace(
            id=100,
            amount=800,
            currency="ARS",
            description="Kiosco",
            category_id=None,
        )

    monkeypatch.setattr(telegram_bot, "_save_expense", fake_save)
    monkeypatch.setattr(telegram_bot, "_quick_saved_text", lambda *_: "✅ Guardado")

    asyncio.run(telegram_bot.handle_expense_image(fake_photo_update, fake_context))

    assert saved[0]["description"] == "Kiosco"
    assert "pending_expense_image" not in fake_context.user_data
    extractor.assert_called_once()


class FakeCallbackQuery:
    def __init__(self, data):
        self.data = data
        self.edited_text = None
        self.reply_markup = None

    async def answer(self):
        pass

    async def edit_message_text(self, text, **kwargs):
        self.edited_text = text
        self.reply_markup = kwargs.get("reply_markup")


def test_save_callback_categorizes_and_saves_without_payment_method(monkeypatch):
    query = FakeCallbackQuery("expenseimg:draft-42:save")
    update = SimpleNamespace(
        callback_query=query,
        effective_chat=SimpleNamespace(id=987),
        effective_user=SimpleNamespace(full_name="Test"),
    )
    context = SimpleNamespace(
        user_data={
            "user_id": 42,
            "pending_expense_image": {
                "draft_id": "draft-42",
                "amount": 15200,
                "currency": "ARS",
                "description": "Supermercado Coto",
                "date": "2026-10-29",
                "source_type": "bank_notification",
            },
        }
    )
    monkeypatch.setattr(telegram_bot, "_get_user_by_chat_id", lambda _: SimpleNamespace(id=42))
    db = SimpleNamespace(close=lambda: None)
    expense = SimpleNamespace(
        id=105,
        amount=15200,
        currency="ARS",
        description="Supermercado Coto",
        category_id=7,
    )
    monkeypatch.setattr(telegram_bot, "SessionLocal", lambda: db)
    monkeypatch.setattr(
        telegram_bot,
        "_instant_categorize",
        lambda parsed, user_id, _db: (7, [SimpleNamespace(id=7, name="Alimentos")]),
    )
    saved_values = {}

    def fake_save(parsed, **kwargs):
        saved_values.update(parsed=parsed, kwargs=kwargs)
        return expense

    monkeypatch.setattr(telegram_bot, "_save_expense", fake_save)
    monkeypatch.setattr(telegram_bot, "_quick_saved_text", lambda *_: "✅ Guardado")

    asyncio.run(telegram_bot.handle_expense_image_callback(update, context))

    assert saved_values["parsed"] == {
        "amount": 15200,
        "description": "Supermercado Coto",
        "date": "2026-10-29",
        "currency": "ARS",
    }
    assert saved_values["kwargs"]["predicted_category_id"] == 7
    assert saved_values["kwargs"]["card_id"] is None
    assert saved_values["kwargs"]["account_id"] is None
    assert query.edited_text == "✅ Guardado"
    assert "pending_expense_image" not in context.user_data


def test_save_failure_clears_pending_and_logs_only_exception_type(monkeypatch, caplog):
    query = FakeCallbackQuery("expenseimg:draft-42:save")
    update = SimpleNamespace(
        callback_query=query,
        effective_chat=SimpleNamespace(id=987),
        effective_user=SimpleNamespace(full_name="Test"),
    )
    context = SimpleNamespace(
        user_data={
            "user_id": 42,
            "pending_expense_image": {
                "draft_id": "draft-42",
                "amount": 15200,
                "currency": "ARS",
                "description": "Sensitive Merchant",
                "date": "2026-10-29",
            },
        }
    )
    monkeypatch.setattr(telegram_bot, "_get_user_by_chat_id", lambda _: SimpleNamespace(id=42))
    monkeypatch.setattr(telegram_bot, "SessionLocal", lambda: SimpleNamespace(close=lambda: None))
    monkeypatch.setattr(
        telegram_bot,
        "_instant_categorize",
        lambda *_: (None, []),
    )

    def fail_save(*_args, **_kwargs):
        raise RuntimeError("amount=15200 merchant=Sensitive Merchant description=Sensitive")

    monkeypatch.setattr(telegram_bot, "_save_expense", fail_save)
    caplog.set_level("ERROR")

    asyncio.run(telegram_bot.handle_expense_image_callback(update, context))

    assert "Revisá tus gastos" in query.edited_text
    assert "pending_expense_image" not in context.user_data
    assert "RuntimeError" in caplog.text
    assert "15200" not in caplog.text
    assert "Sensitive Merchant" not in caplog.text


@pytest.mark.parametrize(
    ("callback_data", "expected"),
    [("edit", "Mandame el gasto corregido"), ("cancel", "Cancelado.")],
)
def test_edit_and_cancel_clear_the_pending_draft(monkeypatch, callback_data, expected):
    query = FakeCallbackQuery(f"expenseimg:draft-42:{callback_data}")
    update = SimpleNamespace(
        callback_query=query,
        effective_chat=SimpleNamespace(id=987),
    )
    context = SimpleNamespace(
        user_data={
            "user_id": 42,
            "pending_expense_image": {"draft_id": "draft-42", "amount": 100},
        }
    )
    monkeypatch.setattr(telegram_bot, "_get_user_by_chat_id", lambda _: SimpleNamespace(id=42))

    asyncio.run(telegram_bot.handle_expense_image_callback(update, context))

    assert expected in query.edited_text
    assert "pending_expense_image" not in context.user_data


def test_two_images_are_saved_independently_without_a_pending_draft(
    monkeypatch, fake_photo_update, fake_context
):
    results = [
        ExpenseImageResult(
            status="ok",
            drafts=[
                ExpenseDraft(
                    amount=100,
                    currency="ARS",
                    description="Comercio A",
                    date=date(2026, 10, 29),
                    confidence="high",
                    source_type="paper_receipt",
                ),
            ],
            reason=None,
            message="Detecté un total.",
        ),
        ExpenseImageResult(
            status="ok",
            drafts=[
                ExpenseDraft(
                    amount=200,
                    currency="ARS",
                    description="Comercio B",
                    date=date(2026, 10, 30),
                    confidence="high",
                    source_type="paper_receipt",
                ),
            ],
            reason=None,
            message="Detecté un total.",
        ),
    ]
    extract = Mock(side_effect=results)
    monkeypatch.setattr(telegram_bot, "extract_expense_from_image", extract)
    monkeypatch.setattr(telegram_bot, "SessionLocal", lambda: SimpleNamespace(close=lambda: None))
    monkeypatch.setattr(
        telegram_bot,
        "_instant_categorize",
        lambda *_: (None, []),
    )
    saved = []
    next_id = iter([101, 102])

    def fake_save(parsed, **_kwargs):
        saved.append(parsed)
        return SimpleNamespace(
            id=next(next_id),
            amount=parsed["amount"],
            currency=parsed["currency"],
            description=parsed["description"],
            category_id=None,
        )

    monkeypatch.setattr(telegram_bot, "_save_expense", fake_save)
    monkeypatch.setattr(telegram_bot, "_quick_saved_text", lambda *_: "✅ Guardado")

    asyncio.run(telegram_bot.handle_expense_image(fake_photo_update, fake_context))
    fake_photo_update.message.photo = [FakeMedia(data=b"second-image")]
    asyncio.run(telegram_bot.handle_expense_image(fake_photo_update, fake_context))

    assert [call.args[0] for call in extract.call_args_list] == [
        b"image-bytes",
        b"second-image",
    ]
    assert [item["description"] for item in saved] == ["Comercio A", "Comercio B"]
    assert "pending_expense_image" not in fake_context.user_data
    callbacks = [
        markup.inline_keyboard[0][0].callback_data
        for markup in fake_photo_update.message.reply_markups
    ]
    assert callbacks == ["quickedit:101", "quickedit:102"]


def test_image_with_two_drafts_saves_both_and_offers_batch_undo(
    monkeypatch, fake_photo_update, fake_context
):
    extract = Mock(
        return_value=ExpenseImageResult(
            status="ok",
            drafts=[
                ExpenseDraft(
                    amount=100,
                    description="Comercio A",
                    date=date(2026, 10, 29),
                    source_type="statement",
                ),
                ExpenseDraft(
                    amount=200,
                    description="Comercio B",
                    date=date(2026, 10, 29),
                    source_type="statement",
                ),
            ],
            message="Detecté 2 gastos.",
        )
    )
    monkeypatch.setattr(telegram_bot, "extract_expense_from_image", extract)
    monkeypatch.setattr(telegram_bot, "SessionLocal", lambda: SimpleNamespace(close=lambda: None))
    monkeypatch.setattr(telegram_bot, "_instant_categorize", lambda *_: (None, []))
    saved = []
    ids = iter([201, 202])

    def fake_save(parsed, **kwargs):
        saved.append(parsed)
        return SimpleNamespace(
            id=next(ids),
            amount=parsed["amount"],
            currency=parsed["currency"],
            description=parsed["description"],
            date=date(2026, 10, 29),
            installment_total=None,
            installment_number=None,
        )

    monkeypatch.setattr(telegram_bot, "_save_expense", fake_save)

    asyncio.run(telegram_bot.handle_expense_image(fake_photo_update, fake_context))

    assert [item["description"] for item in saved] == ["Comercio A", "Comercio B"]
    assert "2 gastos guardados" in fake_photo_update.message.replies[-1]
    callbacks = [
        button.callback_data
        for row in fake_photo_update.message.reply_markups[-1].inline_keyboard
        for button in row
    ]
    assert "undobatch:last" in callbacks
    assert fake_context.user_data["last_batch_ids"] == "201,202"


def test_image_draft_passes_installment_metadata(monkeypatch, fake_photo_update, fake_context):
    extract = Mock(
        return_value=ExpenseImageResult(
            status="ok",
            drafts=[
                ExpenseDraft(
                    amount=15000,
                    description="Netflix",
                    date=date(2026, 10, 29),
                    source_type="statement",
                    installment_number=3,
                    installment_total=12,
                    amount_kind="installment",
                )
            ],
            message="Detecté un gasto.",
        )
    )
    monkeypatch.setattr(telegram_bot, "extract_expense_from_image", extract)
    monkeypatch.setattr(telegram_bot, "SessionLocal", lambda: SimpleNamespace(close=lambda: None))
    monkeypatch.setattr(telegram_bot, "_instant_categorize", lambda *_: (None, []))
    captured = {}

    def fake_save(parsed, **kwargs):
        captured.update(kwargs)
        return SimpleNamespace(
            id=203,
            amount=15000,
            currency="ARS",
            description="Netflix",
            installment_total=12,
            installment_number=3,
        )

    monkeypatch.setattr(telegram_bot, "_save_expense", fake_save)
    monkeypatch.setattr(telegram_bot, "_quick_saved_text", lambda *_: "✅ Guardado")

    asyncio.run(telegram_bot.handle_expense_image(fake_photo_update, fake_context))

    assert captured["installment_total"] == 12
    assert captured["installment_number"] == 3
    assert captured["amount_is_total"] is False


def test_image_draft_passes_total_installment_metadata(
    monkeypatch, fake_photo_update, fake_context
):
    extract = Mock(
        return_value=ExpenseImageResult(
            status="ok",
            drafts=[
                ExpenseDraft(
                    amount=24000,
                    description="Fravega",
                    date=date(2026, 10, 29),
                    source_type="bank_notification",
                    installment_number=1,
                    installment_total=6,
                    amount_kind="total",
                )
            ],
            message="Detecté un gasto.",
        )
    )
    monkeypatch.setattr(telegram_bot, "extract_expense_from_image", extract)
    monkeypatch.setattr(telegram_bot, "SessionLocal", lambda: SimpleNamespace(close=lambda: None))
    monkeypatch.setattr(telegram_bot, "_instant_categorize", lambda *_: (None, []))
    captured = {}

    def fake_save(parsed, **kwargs):
        captured.update(kwargs)
        return SimpleNamespace(
            id=204,
            amount=4000,
            currency="ARS",
            description="Fravega",
            installment_total=6,
            installment_number=1,
        )

    monkeypatch.setattr(telegram_bot, "_save_expense", fake_save)
    monkeypatch.setattr(telegram_bot, "_quick_saved_text", lambda *_: "✅ Guardado")

    asyncio.run(telegram_bot.handle_expense_image(fake_photo_update, fake_context))

    assert captured["installment_total"] == 6
    assert captured["installment_number"] == 1
    assert captured["amount_is_total"] is True
