import os

from celery.schedules import crontab

from app.celery_app import celery_app


def _cron_from_env(env_key: str, default_hour: int, default_minute: int, **kwargs):
    """Parse a crontab from env var (format: 'H:M' or 'H:M:dow' or 'H:M:dow:dom')."""
    val = os.getenv(env_key)
    if val:
        parts = val.split(":")
        hour = int(parts[0])
        minute = int(parts[1]) if len(parts) > 1 else 0
        kwargs["day_of_week"] = parts[2] if len(parts) > 2 else None
        kwargs["day_of_month"] = parts[3] if len(parts) > 3 else None
        kwargs = {k: v for k, v in kwargs.items() if v is not None}
        return crontab(hour=hour, minute=minute, **kwargs)
    return crontab(hour=default_hour, minute=default_minute, **kwargs)


celery_app.conf.beat_schedule = {
    "celery-beat-heartbeat": {
        "task": "celery-beat-heartbeat",
        "schedule": crontab(minute="*"),  # every minute
    },
    "execute-due-installments-daily": {
        "task": "app.tasks.scheduled_expenses.execute_due_installments",
        "schedule": _cron_from_env("SCHEDULE_DUE_INSTALLMENTS", 2, 0),
    },
    "execute-due-recurring-daily": {
        "task": "app.tasks.recurring_charges.execute_due_recurring",
        "schedule": _cron_from_env("SCHEDULE_DUE_RECURRING", 2, 15),
    },
    "cleanup-expired-import-jobs-daily": {
        "task": "app.tasks.cleanup_import_jobs.cleanup_expired_import_jobs",
        "schedule": _cron_from_env("SCHEDULE_CLEANUP", 3, 30),
    },
    "daily-uncategorized-expenses": {
        "task": "app.tasks.daily_uncategorized.daily_uncategorized_check",
        "schedule": _cron_from_env("SCHEDULE_UNCATEGORIZED", 11, 0),
    },
    "send-weekly-reports-sunday": {
        "task": "app.tasks.weekly_summary.send_weekly_reports",
        "schedule": _cron_from_env("SCHEDULE_WEEKLY_REPORTS", 1, 30, day_of_week="monday"),
    },
    "generate-monthly-reports": {
        "task": "app.tasks.monthly_report.generate_monthly_reports",
        "schedule": _cron_from_env("SCHEDULE_MONTHLY_REPORTS", 3, 0, day_of_month="1"),
    },
    "suggest-uncategorized-categories-daily": {
        "task": "app.tasks.suggest_uncategorized.suggest_uncategorized_categories",
        "schedule": _cron_from_env("SCHEDULE_SUGGEST_CATEGORIES", 2, 0),
    },
    "categorization-review-scan-daily": {
        "task": "app.tasks.categorization_review.categorization_review_scan",
        "schedule": _cron_from_env("SCHEDULE_CATEGORIZATION_REVIEW", 4, 30),
    },
    "detect-recurring-expenses-daily": {
        "task": "app.tasks.detect_recurring.detect_recurring_expenses",
        "schedule": _cron_from_env("SCHEDULE_DETECT_RECURRING", 3, 0),
    },
    "check-upcoming-recurring-daily": {
        "task": "app.tasks.check_upcoming_recurring.check_upcoming_recurring",
        "schedule": _cron_from_env("SCHEDULE_CHECK_RECURRING", 8, 0),
    },
    "check-upcoming-installments-daily": {
        "task": "app.tasks.check_upcoming_installments.check_upcoming_installments",
        "schedule": _cron_from_env("SCHEDULE_CHECK_INSTALLMENTS", 8, 15),
    },
    "persist-daily-fx-rate": {
        "task": "app.tasks.fx_rates.persist_daily_fx_rate",
        "schedule": _cron_from_env("SCHEDULE_FX_RATE", 10, 30),
    },
    "refresh-uva-rate-monthly": {
        "task": "app.tasks.uva_rates.refresh_uva_rate",
        "schedule": _cron_from_env("SCHEDULE_UVA_RATE", 3, 0, day_of_month="1"),
    },
    "cleanup-audit-logs-daily": {
        "task": "app.tasks.cleanup_audit_logs.cleanup_old_records",
        "schedule": _cron_from_env("SCHEDULE_CLEANUP_AUDIT", 4, 0),
    },
    "check-budget-alerts-daily": {
        "task": "app.tasks.budgets.check_budget_alerts",
        "schedule": _cron_from_env("SCHEDULE_BUDGET_ALERTS", 10, 0),
    },
    # Cada hora: el acceso a Grafana depende de esta lista, y no puede depender
    # de que alguien se loguee en la plataforma para actualizarse.
    "reconcile-grafana-admins-hourly": {
        "task": "app.tasks.grafana_reconcile.reconcile_grafana_admins",
        "schedule": crontab(minute=15),
    },
}
