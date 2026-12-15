"""Telegram application setup and handler registration."""

import asyncio
import contextlib
import logging
import os

from telegram import MenuButtonWebApp, WebAppInfo
from telegram.ext import (
    Application,
    BaseHandler,
    CallbackQueryHandler,
    CommandHandler,
    ConversationHandler,
    MessageHandler,
    filters,
)

from app.telegram.auth import handle_auth, start
from app.telegram.capture import (
    handle_expense_image,
    handle_expense_image_callback,
    handle_voice_message,
)
from app.telegram.confirm_handlers import (
    cancel,
    cancel_callback,
    cmd_cancelar,
    handle_confirm,
    handle_event_confirm,
)
from app.telegram.constants import (
    WAITING_AUTH,
    WAITING_CONFIRM,
    WAITING_EDIT_CONFIRM,
    WAITING_EDIT_FIELD,
    WAITING_EDIT_SELECT,
    WAITING_EDIT_VALUE,
    WAITING_EVENT_CONFIRM,
    WAITING_INSTALLMENT_NUMBER,
    WAITING_INSTALLMENT_QUESTION,
)
from app.telegram.contracts import COMMANDS, menu_commands
from app.telegram.edit_handlers import (
    cmd_deshacer,
    cmd_editar,
    handle_edit_confirm,
    handle_edit_field,
    handle_edit_quick,
    handle_edit_select,
    handle_edit_value,
    handle_undo,
    handle_undo_batch,
)
from app.telegram.payment_handlers import (
    handle_installment_number,
    handle_installment_question,
)
from app.telegram.report_handlers import (
    cmd_ayuda,
    cmd_cuotas,
    cmd_gastos,
    cmd_presupuesto,
    cmd_suscripciones,
    handle_report_callback,
    handle_reportimg_callback,
)
from app.telegram.runtime import bot_module, logger
from app.telegram.text_handlers import handle_message, handle_unsupported_message

# Commands that are handled outside the conversation. The conversation owns
# /start and /editar; everything else is registered globally in group 1 so an
# active conversation still gets the first chance to cancel the operation.
COMMAND_HANDLERS = {
    "gastos": cmd_gastos,
    "presupuesto": cmd_presupuesto,
    "deshacer": cmd_deshacer,
    "suscripciones": cmd_suscripciones,
    "cuotas": cmd_cuotas,
    "ayuda": cmd_ayuda,
    "cancelar": cmd_cancelar,
}
CONVERSATION_COMMANDS = {spec.name for spec in COMMANDS if spec.conversation_entry}


def build_standalone_handlers() -> list[BaseHandler]:
    """Handlers that work without a conversation."""
    handlers: list[BaseHandler] = [
        CommandHandler(name, handler) for name, handler in COMMAND_HANDLERS.items()
    ]
    handlers.extend(
        [
            CallbackQueryHandler(handle_report_callback, pattern=r"^report:"),
            CallbackQueryHandler(handle_reportimg_callback, pattern=r"^reportimg:"),
            CallbackQueryHandler(handle_expense_image_callback, pattern=r"^expenseimg:"),
            CallbackQueryHandler(handle_undo, pattern=r"^undo:"),
            CallbackQueryHandler(handle_undo_batch, pattern=r"^undobatch:"),
            CallbackQueryHandler(cancel_callback, pattern=r"^cancel$"),
        ]
    )
    return handlers


def register_handlers(app: Application) -> None:
    """Register every handler in one group, conversation first.

    PTB processes every group unless ``ApplicationHandlerStop`` is raised, so
    splitting the conversation and the standalone handlers into groups would
    answer the same audio/photo twice. In a single group the first matching
    handler wins: the conversation can cancel a command mid-flow, and the
    standalone handlers still answer when no conversation is active.
    """
    app.add_handler(build_conversation_handler())
    for handler in build_standalone_handlers():
        app.add_handler(handler)
    app.add_handler(MessageHandler(~filters.TEXT & ~filters.COMMAND, handle_unsupported_message))


def build_conversation_handler() -> ConversationHandler:
    """Conversation entry points and states.

    The saved-card ``quickedit`` callback is an entry point so the edit
    conversation actually starts; its ``efield``/``econf`` steps live in the
    conversation states below.
    """
    return ConversationHandler(
        entry_points=[
            CommandHandler("start", start),
            CommandHandler("editar", cmd_editar),
            CallbackQueryHandler(handle_edit_quick, pattern=r"^quickedit:"),
            MessageHandler(filters.VOICE | filters.AUDIO, handle_voice_message),
            MessageHandler(filters.PHOTO | filters.Document.IMAGE, handle_expense_image),
            MessageHandler(filters.TEXT & ~filters.COMMAND, handle_message),
        ],
        states={
            WAITING_AUTH: [MessageHandler(filters.TEXT & ~filters.COMMAND, handle_auth)],
            WAITING_CONFIRM: [CallbackQueryHandler(handle_confirm, pattern=r"^confirm:")],
            WAITING_INSTALLMENT_QUESTION: [
                CallbackQueryHandler(handle_installment_question, pattern=r"^installment:")
            ],
            WAITING_INSTALLMENT_NUMBER: [
                MessageHandler(filters.TEXT & ~filters.COMMAND, handle_installment_number)
            ],
            WAITING_EVENT_CONFIRM: [
                CallbackQueryHandler(handle_event_confirm, pattern=r"^event_link:")
            ],
            WAITING_EDIT_SELECT: [CallbackQueryHandler(handle_edit_select, pattern=r"^edit:")],
            WAITING_EDIT_FIELD: [
                CallbackQueryHandler(handle_edit_field, pattern=r"^efield:"),
                CallbackQueryHandler(handle_edit_quick, pattern=r"^quickedit:"),
            ],
            WAITING_EDIT_VALUE: [
                MessageHandler(filters.TEXT & ~filters.COMMAND, handle_edit_value)
            ],
            WAITING_EDIT_CONFIRM: [CallbackQueryHandler(handle_edit_confirm, pattern=r"^econf:")],
        },
        fallbacks=[
            MessageHandler(filters.COMMAND, cancel),
            CallbackQueryHandler(cancel_callback, pattern=r"^cancel$"),
            MessageHandler(filters.VOICE | filters.AUDIO, handle_voice_message),
            MessageHandler(filters.PHOTO | filters.Document.IMAGE, handle_expense_image),
            MessageHandler(filters.TEXT & ~filters.COMMAND, handle_message),
        ],
        per_message=False,
    )


def start_bot(token: str) -> None:
    """Run the bot synchronously in its own event loop (called from a daemon thread)."""
    logging.getLogger("telegram").setLevel(logging.INFO)
    logging.getLogger("httpx").setLevel(logging.WARNING)
    loop = asyncio.new_event_loop()
    asyncio.set_event_loop(loop)
    try:
        loop.run_until_complete(_run_bot(token))
    except Exception as e:
        logger.error("Bot fatal error: %s", e, exc_info=True)
        raise
    finally:
        loop.close()


async def _post_init(app: Application) -> None:
    """Set menu button, bot commands, and other post-init config."""
    frontend_url = os.getenv("FRONTEND_URL", "")
    if frontend_url:
        try:
            await app.bot.set_chat_menu_button(
                menu_button=MenuButtonWebApp(
                    text="Abrir Oikonomia",
                    web_app=WebAppInfo(url=frontend_url),
                )
            )
            logger.info("Set chat menu button to WebApp: %s", frontend_url)
        except Exception as e:
            logger.warning("Failed to set menu button: %s", e)

    commands = [(spec.name, spec.description) for spec in menu_commands()]
    try:
        await app.bot.set_my_commands(commands)
        logger.info("Bot commands registered")
    except Exception as e:
        logger.warning("Failed to set bot commands: %s", e)


async def _run_bot(token: str) -> None:
    app = Application.builder().token(token).post_init(_post_init).build()
    bot_module()._bot_app = app

    register_handlers(app)

    logger.info("Telegram bot started (polling)")
    await app.initialize()
    await app.start()
    await app.updater.start_polling(drop_pending_updates=True)

    # Write heartbeat to Redis so backend can check bot liveness
    async def _heartbeat():
        import redis.asyncio as aioredis

        redis_url = os.getenv("REDIS_URL", "redis://localhost:6379/0")
        r = aioredis.from_url(redis_url)
        while True:
            with contextlib.suppress(Exception):
                await r.set("bot:heartbeat", "1", ex=60)
            await asyncio.sleep(30)

    heartbeat_task = asyncio.create_task(_heartbeat())

    # Keep running until the process dies
    try:
        await asyncio.Event().wait()
    finally:
        heartbeat_task.cancel()
        await app.updater.stop()
        await app.stop()
        await app.shutdown()
