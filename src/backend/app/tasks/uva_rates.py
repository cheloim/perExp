"""Monthly UVA refresh (BCRA variable 31 / series 7913).

The task is idempotent by date: a re-run on the same day updates the cached
row instead of duplicating it. When BCRA is unavailable it keeps the last
value, so loans keep their ARS estimate instead of breaking.
"""

import logging

from app.celery_app import celery_app
from app.database import SessionLocal
from app.services import loans as loans_service

logger = logging.getLogger(__name__)


@celery_app.task(name="app.tasks.uva_rates.refresh_uva_rate")
def refresh_uva_rate() -> dict:
    db = SessionLocal()
    try:
        row = loans_service.refresh_uva_rate(db)
        if row is None:
            return {"error": "No hay valor de UVA disponible"}
        return {
            "date": row.date.isoformat(),
            "value": float(row.value),
            "source": row.source,
        }
    except Exception as exc:
        db.rollback()
        logger.warning("Could not refresh the UVA rate: %s", exc)
        return {"error": str(exc)}
    finally:
        db.close()
