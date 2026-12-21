"""Shared runtime hooks for the WhatsApp bot package.

Handlers resolve mutable collaborators through :func:`bot_module` so the
composition root (``app.whatsapp_bot``) remains the single patchable namespace
and logging keeps the historical ``app.whatsapp_bot`` channel.
"""

import logging
import sys
from types import ModuleType

logger = logging.getLogger("app.whatsapp_bot")


def bot_module() -> ModuleType:
    """Return the ``app.whatsapp_bot`` compatibility module.

    Looking it up in ``sys.modules`` avoids a circular import at module load
    time. Import it lazily when the package is loaded before the composition
    root.
    """
    module = sys.modules.get("app.whatsapp_bot")
    if module is None:
        import app.whatsapp_bot as module
    return module
