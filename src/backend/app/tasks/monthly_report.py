"""Celery tasks for monthly reports: orchestration, state and notifications.

Report data assembly lives in ``app.services.monthly_report_data``; pure
calculations live in ``app.domain.reports``.
"""

import json
import logging
from datetime import date, datetime, timedelta

from app.celery_app import celery_app
from app.database import SessionLocal
from app.models import MonthlyReport, Notification, User
from app.services.date_utils import MONTHS_ES
from app.services.monthly_report_data import generate_report_data as _generate_report_data
from app.services.notify import notification_excerpt

logger = logging.getLogger(__name__)

# A PENDING row younger than this already has a worker on it. Older rows lost
# their worker (deploy, crash, Redis flush) and are safe to retry.
PENDING_REPORT_STALE_AFTER = timedelta(hours=1)


def report_needs_generation(report: MonthlyReport | None) -> bool:
    """Whether the monthly or on-demand flow should generate this report.

    READY is final and must never be overwritten. A fresh PENDING row is
    already being generated, so it is not duplicated. FAILED rows and stale
    PENDING rows are retried in place: the unique (user_id, month) index forbids
    creating a second row.
    """
    if report is None:
        return True
    if report.status == "READY":
        return False
    if report.status == "PENDING" and report.created_at is not None:
        return datetime.utcnow() - report.created_at >= PENDING_REPORT_STALE_AFTER
    return True


def mark_report_pending(report: MonthlyReport) -> None:
    """Reset a row for a new generation attempt without creating another one.

    While PENDING, created_at marks the start of the current attempt (the model
    has no updated_at), so a second request does not treat a retry as stale and
    enqueue a duplicate worker.
    """
    report.status = "PENDING"
    report.error_message = None
    report.generated_at = None
    report.created_at = datetime.utcnow()


@celery_app.task(
    name="app.tasks.monthly_report.generate_single_report",
    bind=True,
    max_retries=3,
    retry_backoff=True,
    retry_backoff_max=60,
    autoretry_for=(TimeoutError, OSError, ConnectionError),
)
def generate_single_report(self, user_id: int, month_str: str):
    """
    Generate a single monthly report for a user.
    Called on-demand from the API. Creates notification when done.
    Retries up to 3 times on transient errors (timeout, OS, connection).
    """
    db = SessionLocal()
    try:
        # Pick up PENDING rows and FAILED rows from previous attempts. READY
        # rows are final: a duplicate or late task must not overwrite them.
        report = (
            db.query(MonthlyReport)
            .filter(
                MonthlyReport.user_id == user_id,
                MonthlyReport.month == month_str,
                MonthlyReport.status.in_(("PENDING", "FAILED")),
            )
            .first()
        )
        if not report:
            logger.warning(
                f"[MONTHLY REPORT] No pending report found for user {user_id}, month {month_str}"
            )
            return

        # Retry in place: the unique (user_id, month) index only allows one row.
        mark_report_pending(report)
        db.commit()

        # Generate report data. The HTML export is rendered on demand from
        # report_data; new reports do not store a PNG/PDF.
        report_data = _generate_report_data(user_id, month_str, db)
        report.report_data = json.dumps(report_data)
        report.png_data = None
        report.pdf_data = None
        report.status = "READY"
        report.error_message = None
        report.generated_at = datetime.utcnow()

        # Create notification
        y_n, m_n = int(month_str[:4]), int(month_str[5:7])
        month_name = MONTHS_ES.get(m_n, str(m_n))
        notification = Notification(
            user_id=user_id,
            type="monthly_report_ready",
            title=f"Reporte generado: {month_name} {y_n}",
            body="Tu reporte mensual está listo para descargar.",
            data=json.dumps({"month": month_str}),
            read=False,
        )
        db.add(notification)
        db.commit()
        logger.info(f"[MONTHLY REPORT] Generated report for user {user_id}, month {month_str}")

    except Exception as e:
        logger.error(f"[MONTHLY REPORT] Error generating report for user {user_id}: {e}")
        logger.exception("[MONTHLY REPORT] Traceback for report failure")

        # Mark as failed
        try:
            db.rollback()
            report = (
                db.query(MonthlyReport)
                .filter(
                    MonthlyReport.user_id == user_id,
                    MonthlyReport.month == month_str,
                    MonthlyReport.status.in_(("PENDING", "FAILED")),
                )
                .first()
            )
            if report:
                report.status = "FAILED"
                report.error_message = str(e)[:500]
                report.generated_at = None
                db.commit()

            # Create error notification
            y_n, m_n = int(month_str[:4]), int(month_str[5:7])
            month_name = MONTHS_ES.get(m_n, str(m_n))
            notification = Notification(
                user_id=user_id,
                type="monthly_report_failed",
                title=f"Error al generar reporte: {month_name} {y_n}",
                body=f"No se pudo generar: {notification_excerpt(e)}",
                data=json.dumps({"month": month_str, "error": str(e)}),
                read=False,
            )
            db.add(notification)
            db.commit()

            # Send email alert to admin
            from app.services.email import send_report_failure_email

            send_report_failure_email(user_id, month_str, str(e))

        except Exception:
            db.rollback()

    finally:
        db.close()


@celery_app.task(name="app.tasks.monthly_report.generate_monthly_reports")
def generate_monthly_reports():
    """
    Generate monthly reports for all users for LAST month.
    Runs on the 1st of each month at 03:00 UTC.
    """
    from app.services.date_utils import add_months

    today = date.today()
    prev_month = add_months(today.replace(day=1), -1)
    month_str = prev_month.strftime("%Y-%m")

    db = SessionLocal()
    try:
        from app.services.task_tracker import record_task_run

        users = db.query(User).filter(User.is_active == True).all()
        generated_count = 0

        for user in users:
            report = (
                db.query(MonthlyReport)
                .filter(MonthlyReport.user_id == user.id, MonthlyReport.month == month_str)
                .first()
            )
            if report is not None and not report_needs_generation(report):
                continue

            if report is None:
                report = MonthlyReport(
                    user_id=user.id,
                    month=month_str,
                    status="PENDING",
                )
                db.add(report)
            else:
                # FAILED or stale PENDING: retry the existing row instead of
                # violating the unique (user_id, month) index with a new one.
                mark_report_pending(report)
            db.commit()

            try:
                report_data = _generate_report_data(user.id, month_str, db)

                # The HTML export is rendered on demand from report_data;
                # new reports do not store a PNG/PDF.
                report.report_data = json.dumps(report_data)
                report.png_data = None
                report.pdf_data = None
                report.status = "READY"
                report.error_message = None
                report.generated_at = datetime.utcnow()

                # Create notification
                y_n, m_n = int(month_str[:4]), int(month_str[5:7])
                month_name = MONTHS_ES.get(m_n, str(m_n))
                notification = Notification(
                    user_id=user.id,
                    type="monthly_report_ready",
                    title=f"Reporte generado: {month_name} {y_n}",
                    body="Tu reporte mensual está listo para descargar.",
                    data=json.dumps({"month": month_str}),
                    read=False,
                )
                db.add(notification)
                db.commit()
                generated_count += 1

            except Exception as e:
                logger.error(f"[MONTHLY REPORT] Error generating for user {user.id}: {e}")

                # Mark the same row as failed so the next run can retry it.
                try:
                    db.rollback()
                    failed_report = (
                        db.query(MonthlyReport)
                        .filter(
                            MonthlyReport.user_id == user.id,
                            MonthlyReport.month == month_str,
                            MonthlyReport.status.in_(("PENDING", "FAILED")),
                        )
                        .first()
                    )
                    if failed_report:
                        failed_report.status = "FAILED"
                        failed_report.error_message = str(e)[:500]
                        failed_report.generated_at = None
                        db.commit()

                    # Send email alert to admin
                    from app.services.email import send_report_failure_email

                    send_report_failure_email(user.id, month_str, str(e))
                except Exception:
                    db.rollback()

                continue

        db.commit()
        logger.info(f"[MONTHLY REPORT] Generated {generated_count} reports for {month_str}")
        record_task_run("generate-monthly-reports", success=True)
    except Exception as e:
        logger.error(f"[MONTHLY REPORT] Error: {e}")
        record_task_run("generate-monthly-reports", success=False)
        db.rollback()
    finally:
        db.close()
