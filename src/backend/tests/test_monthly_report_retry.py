"""Monthly report retry policy: FAILED rows are retried in place, READY rows are final."""

import json
from datetime import date, datetime, timedelta

import pytest

from app.models import MonthlyReport, User
from app.services.date_utils import add_months
from app.tasks import monthly_report


class _SessionProxy:
    """Stand in for SessionLocal without closing the test session."""

    def __init__(self, session):
        self._session = session

    def __getattr__(self, name):
        return getattr(self._session, name)

    def close(self) -> None:
        pass


def _create_user(db, email: str = "monthly-report-retry@example.com") -> User:
    user = User(email=email, full_name="Monthly Report Retry", email_verified=True)
    db.add(user)
    db.flush()
    return user


def _previous_month() -> str:
    return add_months(date.today().replace(day=1), -1).strftime("%Y-%m")


@pytest.fixture
def task_db(db, monkeypatch):
    monkeypatch.setattr(monthly_report, "SessionLocal", lambda: _SessionProxy(db))
    monkeypatch.setattr("app.services.task_tracker.record_task_run", lambda *args, **kwargs: None)
    return db


@pytest.fixture
def report_generation(monkeypatch):
    calls = []

    def _generate(user_id: int, month_str: str, db) -> dict:
        calls.append((user_id, month_str))
        return {"month": month_str, "total_expenses": 123.0}

    monkeypatch.setattr(monthly_report, "_generate_report_data", _generate)
    monkeypatch.setattr(
        "app.services.pdf_report.generate_report_image",
        lambda report_data, user_name: b"generated-png",
    )
    return calls


def _single_report(db, user_id: int, month: str) -> MonthlyReport:
    reports = db.query(MonthlyReport).filter(MonthlyReport.user_id == user_id).all()
    assert len(reports) == 1
    assert reports[0].month == month
    return reports[0]


def test_monthly_task_retries_failed_report_in_place(task_db, report_generation):
    user = _create_user(task_db)
    month = _previous_month()
    failed = MonthlyReport(
        user_id=user.id,
        month=month,
        status="FAILED",
        error_message="cannot import name 'MONTHS_ES' from 'app.services.date_utils'",
    )
    task_db.add(failed)
    task_db.flush()
    failed_id = failed.id

    monthly_report.generate_monthly_reports()

    task_db.expire_all()
    report = _single_report(task_db, user.id, month)
    assert report.id == failed_id
    assert report.status == "READY"
    assert report.error_message is None
    assert report.generated_at is not None
    assert report.png_data == b"generated-png"
    assert json.loads(report.report_data)["total_expenses"] == 123.0
    assert report_generation == [(user.id, month)]


def test_monthly_task_keeps_ready_report(task_db, report_generation):
    user = _create_user(task_db)
    month = _previous_month()
    generated_at = datetime(2026, 1, 15, 12, 0, 0)
    ready = MonthlyReport(
        user_id=user.id,
        month=month,
        status="READY",
        report_data='{"total_expenses": 7}',
        png_data=b"original-png",
        generated_at=generated_at,
    )
    task_db.add(ready)
    task_db.flush()

    monthly_report.generate_monthly_reports()

    task_db.expire_all()
    report = _single_report(task_db, user.id, month)
    assert report.status == "READY"
    assert report.generated_at == generated_at
    assert report.png_data == b"original-png"
    assert json.loads(report.report_data)["total_expenses"] == 7
    assert report_generation == []


def test_monthly_task_skips_fresh_pending_report(task_db, report_generation):
    user = _create_user(task_db)
    month = _previous_month()
    pending = MonthlyReport(
        user_id=user.id,
        month=month,
        status="PENDING",
        created_at=datetime.utcnow(),
    )
    task_db.add(pending)
    task_db.flush()
    pending_id = pending.id

    monthly_report.generate_monthly_reports()

    task_db.expire_all()
    report = _single_report(task_db, user.id, month)
    assert report.id == pending_id
    assert report.status == "PENDING"
    assert report_generation == []


def test_monthly_task_retries_stale_pending_report(task_db, report_generation):
    user = _create_user(task_db)
    month = _previous_month()
    stale = MonthlyReport(
        user_id=user.id,
        month=month,
        status="PENDING",
        created_at=datetime.utcnow() - timedelta(hours=2),
    )
    task_db.add(stale)
    task_db.flush()
    stale_id = stale.id

    monthly_report.generate_monthly_reports()

    task_db.expire_all()
    report = _single_report(task_db, user.id, month)
    assert report.id == stale_id
    assert report.status == "READY"
    assert report.generated_at is not None
    assert report_generation == [(user.id, month)]


def test_on_demand_requeues_failed_report_and_regenerates_it(
    task_db, report_generation, monkeypatch
):
    from app.services.dashboard_reports import request_monthly_report

    user = _create_user(task_db)
    month = _previous_month()
    failed = MonthlyReport(
        user_id=user.id,
        month=month,
        status="FAILED",
        error_message="cannot import name 'MONTHS_ES' from 'app.services.date_utils'",
    )
    task_db.add(failed)
    task_db.flush()
    failed_id = failed.id

    real_task = monthly_report.generate_single_report
    dispatched = []

    class _SynchronousTask:
        def delay(self, user_id: int, month_str: str) -> None:
            dispatched.append((user_id, month_str))
            real_task(user_id, month_str)

    monkeypatch.setattr(monthly_report, "generate_single_report", _SynchronousTask())

    result = request_monthly_report(month, task_db, user)

    assert result == {"month": month, "status": "queued"}
    assert dispatched == [(user.id, month)]
    task_db.expire_all()
    report = _single_report(task_db, user.id, month)
    assert report.id == failed_id
    assert report.status == "READY"
    assert report.error_message is None
    assert report.generated_at is not None
    assert report.png_data == b"generated-png"
    assert report_generation == [(user.id, month)]


def test_on_demand_does_not_overwrite_ready_report(task_db, report_generation, monkeypatch):
    from app.services.dashboard_reports import request_monthly_report

    user = _create_user(task_db)
    month = _previous_month()
    generated_at = datetime(2026, 2, 1, 9, 0, 0)
    ready = MonthlyReport(
        user_id=user.id,
        month=month,
        status="READY",
        report_data='{"total_expenses": 42}',
        png_data=b"original-png",
        generated_at=generated_at,
    )
    task_db.add(ready)
    task_db.flush()

    def _unexpected_delay(*args, **kwargs):
        raise AssertionError("READY reports must not be dispatched again")

    monkeypatch.setattr(monthly_report.generate_single_report, "delay", _unexpected_delay)

    result = request_monthly_report(month, task_db, user)

    assert result == {"month": month, "status": "already_exists"}
    task_db.expire_all()
    report = _single_report(task_db, user.id, month)
    assert report.status == "READY"
    assert report.generated_at == generated_at
    assert report.png_data == b"original-png"
    assert report_generation == []
