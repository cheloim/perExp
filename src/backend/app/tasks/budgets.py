"""Budget alerts Celery task - checks budget thresholds and sends notifications.

Uses the shared notify_user() service so the per-user channel preference
(inapp/telegram/both/none) and the budget_alerts_enabled toggle are honored.
Alerts fire once per category budget per month, at the highest newly crossed
level (default 75%/90%/100%). Macro-group alerts are intentionally not emitted
and the 20% umbrella never sends notifications.
"""

import logging
from datetime import date

from app.celery_app import celery_app
from app.database import SessionLocal
from app.models import BudgetPlanCategory, Category, Setting, User
from app.services import budget_plan
from app.services.budget_helpers import (
    existing_alert_levels,
    get_alert_levels,
    highest_new_alert_level,
)
from app.services.budget_helpers import (
    get_group_user_ids as _get_group_user_ids,
)
from app.services.budget_spending import spending_for_category
from app.services.money import format_money
from app.services.notify import notify_user
from app.services.task_tracker import record_task_run

logger = logging.getLogger(__name__)


def _alerts_disabled(db, user_id: int) -> bool:
    setting = db.query(Setting).filter(Setting.key == f"{user_id}:budget_alerts_enabled").first()
    return bool(setting and setting.value.lower() in ("false", "0", "no"))


@celery_app.task(name="app.tasks.budgets.check_budget_alerts")
def check_budget_alerts():
    """
    Check category budget thresholds from the current month snapshot and send
    notifications via configured channels. Runs daily at 10:00 UTC (07:00 ARS).
    """
    db = SessionLocal()
    try:
        today = date.today()
        year, month = today.year, today.month
        month_key = f"{year}-{month:02d}"

        users = db.query(User).filter(User.is_active == True).all()  # noqa: E712

        alerts_sent = 0
        for user in users:
            if _alerts_disabled(db, user.id):
                continue

            uid_list = _get_group_user_ids(user.id, db)
            plan = budget_plan.get_reference_plan(db, user.id, month_key)
            if plan is None:
                continue

            rows = (
                db.query(BudgetPlanCategory)
                .filter(
                    BudgetPlanCategory.plan_id == plan.id,
                    BudgetPlanCategory.is_active == True,  # noqa: E712
                    BudgetPlanCategory.amount.isnot(None),
                )
                .all()
            )

            for row in rows:
                if float(row.amount or 0) <= 0:
                    continue
                if row.group_name not in budget_plan.EXPENSE_GROUPS:
                    continue
                cat = db.query(Category).filter(Category.id == row.category_id).first()
                if cat is None:
                    continue

                budget_amount = float(row.amount)
                spent = spending_for_category(
                    int(row.category_id), year, month, uid_list, db, plan.currency
                )
                pct = spent / budget_amount
                existing_levels = existing_alert_levels(
                    db, user.id, month_key, category_id=row.category_id
                )
                level = highest_new_alert_level(pct, get_alert_levels(row), existing_levels)
                if level is None:
                    continue

                is_exceeded = pct >= 1.0 or level >= 1.0
                status = "exceeded" if is_exceeded else "warning"
                notify_user(
                    db,
                    user.id,
                    "budget_warning",
                    f"{'🔴 Excedido' if is_exceeded else '🟡 Alerta'}: {cat.name}",
                    f"Presupuesto {format_money(budget_amount, plan.currency)} | Gastado {format_money(spent, plan.currency)} ({pct:.0%})",
                    {
                        "category_id": row.category_id,
                        "category_name": cat.name,
                        "month": month_key,
                        "budget_amount": budget_amount,
                        "spent_amount": spent,
                        "percentage": pct,
                        "status": status,
                        "level": level,
                    },
                )
                alerts_sent += 1

        db.commit()
        logger.info(f"[BUDGET ALERTS] Sent {alerts_sent} alerts for {month_key}")
        record_task_run("check-budget-alerts-daily", success=True)

    except Exception as e:
        logger.error(f"[BUDGET ALERTS] Error: {e}")
        record_task_run("check-budget-alerts-daily", success=False)
        db.rollback()
    finally:
        db.close()
