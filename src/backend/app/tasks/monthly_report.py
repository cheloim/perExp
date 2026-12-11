import json
import logging
import re
from calendar import monthrange
from collections import defaultdict
from datetime import date, datetime, timedelta
from typing import TypedDict

from app.celery_app import celery_app
from app.database import SessionLocal
from app.models import Category, Expense, MonthlyReport, Notification, Tag, User
from app.routers.groups import get_group_user_ids
from app.services.aggregation import ars_amount_expression, to_ars
from app.services.aggregation import fallback_rate as resolve_fallback_rate
from app.services.date_utils import MONTHS_ES
from app.services.money import format_money
from app.services.notify import notification_excerpt
from app.services.report_signals import build_signals
from app.services.seasonal_calendar import seasonal_events

logger = logging.getLogger(__name__)

# A PENDING row younger than this already has a worker on it. Older rows lost
# their worker (deploy, crash, Redis flush) and are safe to retry.
PENDING_REPORT_STALE_AFTER = timedelta(hours=1)


class FutureMonthEntry(TypedDict):
    month: str
    total: float
    count: int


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


LOAN_TYPE_LABELS = {
    "hipotecario": "Hipotecario",
    "prendario": "Prendario",
    "personal": "Personal",
}


def _suggested_reserve(compare_3m: list[dict]) -> int | None:
    """Reserve suggestion from the 3-month average of discretionary spend."""
    tokens = ("ocio", "entretenimiento", "regalo", "salida", "turismo")
    candidates = [
        item
        for item in compare_3m
        if any(token in str(item.get("name", "")).lower() for token in tokens)
    ]
    if not candidates:
        return None
    average = max(float(item.get("average", 0)) for item in candidates)
    if average <= 0:
        return None
    return int(round(average * 1.15 / 10000.0) * 10000)


def _format_uva(value: float) -> str:
    """Format a UVA amount with Argentine separators (no currency symbol)."""
    return f"{value:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".") + " UVA"


def _generate_report_data(user_id: int, month_str: str, db) -> dict:
    """Generate the monthly report data for a user and month."""
    from app.services.date_utils import add_months

    y, m = int(month_str[:4]), int(month_str[5:7])
    target_start = date(y, m, 1)
    target_end = date(y, m, monthrange(y, m)[1])

    uid_list = get_group_user_ids(user_id, db)

    from sqlalchemy import func

    month_filter = [
        Expense.user_id.in_(uid_list),
        Expense.date >= target_start,
        Expense.date <= target_end,
    ]
    converted = ars_amount_expression(db, uid_list)
    fallback = resolve_fallback_rate(db)
    total_expenses = (
        db.query(func.coalesce(func.sum(func.abs(converted)), 0.0))
        .filter(*month_filter, Expense.is_income == False)
        .scalar()
    )
    total_income = (
        db.query(func.coalesce(func.sum(func.abs(converted)), 0.0))
        .filter(*month_filter, Expense.is_income == True)
        .scalar()
    )
    count = (
        db.query(func.count(Expense.id)).filter(*month_filter, Expense.is_income == False).scalar()
    )

    # Single preload of categories involved (no per-row .first())
    cat_ids_in_month = {
        r[0]
        for r in db.query(Expense.category_id)
        .filter(*month_filter, Expense.category_id.isnot(None))
        .distinct()
        .all()
    }
    cats = (
        db.query(Category).filter(Category.id.in_(cat_ids_in_month)).all()
        if cat_ids_in_month
        else []
    )
    cat_by_id = {c.id: c for c in cats}
    parent_ids = {c.parent_id for c in cats if c.parent_id}
    if parent_ids:
        for p in db.query(Category).filter(Category.id.in_(parent_ids)).all():
            cat_by_id[p.id] = p

    def _cat_label(cat_id: int | None) -> tuple[str, str]:
        if not cat_id or cat_id not in cat_by_id:
            return "Sin categoría", "#6b7280"
        cat = cat_by_id[cat_id]
        name, color = cat.name, cat.color or "#6b7280"
        parent = cat_by_id.get(cat.parent_id) if cat.parent_id else None
        # A parent owned by someone else is not this user's tree (issue #481):
        # parent_id is not trustworthy, and a foreign name must never reach
        # the report through the label.
        if parent is not None and parent.user_id == cat.user_id:
            name = f"{parent.name} > {cat.name}"
        return name, color

    # By category (all, for pie chart) — aggregated in SQL
    cat_rows = (
        db.query(
            Expense.category_id,
            func.coalesce(func.sum(func.abs(converted)), 0.0),
            func.count(Expense.id),
        )
        .filter(*month_filter, Expense.is_income == False)
        .group_by(Expense.category_id)
        .all()
    )
    by_cat = defaultdict(lambda: {"total": 0.0, "count": 0, "name": "", "color": ""})
    for cat_id, cat_total, cat_count in cat_rows:
        name, color = _cat_label(cat_id)
        by_cat[cat_id or 0]["total"] = float(cat_total)
        by_cat[cat_id or 0]["count"] = cat_count
        by_cat[cat_id or 0]["name"] = name
        by_cat[cat_id or 0]["color"] = color

    all_categories = sorted(by_cat.values(), key=lambda x: x["total"], reverse=True)
    top_categories = all_categories[:5]

    # Previous month for comparison — SQL scalars (no row hydration)
    prev_start = add_months(target_start, -1)
    prev_end = date(
        prev_start.year, prev_start.month, monthrange(prev_start.year, prev_start.month)[1]
    )
    prev_filter = [
        Expense.user_id.in_(uid_list),
        Expense.date >= prev_start,
        Expense.date <= prev_end,
    ]
    previous_total = (
        db.query(func.coalesce(func.sum(func.abs(converted)), 0.0))
        .filter(*prev_filter, Expense.is_income == False)
        .scalar()
    )
    previous_income = (
        db.query(func.coalesce(func.sum(func.abs(converted)), 0.0))
        .filter(*prev_filter, Expense.is_income == True)
        .scalar()
    )

    # Same month last year for comparison — SQL scalars
    last_year_start = date(y - 1, m, 1)
    last_year_end = date(y - 1, m, monthrange(y - 1, m)[1])
    ly_filter = [
        Expense.user_id.in_(uid_list),
        Expense.date >= last_year_start,
        Expense.date <= last_year_end,
    ]
    last_year_total = (
        db.query(func.coalesce(func.sum(func.abs(converted)), 0.0))
        .filter(*ly_filter, Expense.is_income == False)
        .scalar()
    )
    last_year_income = (
        db.query(func.coalesce(func.sum(func.abs(converted)), 0.0))
        .filter(*ly_filter, Expense.is_income == True)
        .scalar()
    )

    # Category comparison vs last month — SQL grouped
    prev_cat_rows = (
        db.query(
            Expense.category_id,
            func.coalesce(func.sum(func.abs(converted)), 0.0),
        )
        .filter(*prev_filter, Expense.is_income == False)
        .group_by(Expense.category_id)
        .all()
    )
    prev_by_cat = defaultdict(float)
    for cat_id, cat_total in prev_cat_rows:
        name, _ = _cat_label(cat_id)
        prev_by_cat[name] += float(cat_total)

    category_comparison = []
    for cat in all_categories[:8]:
        prev_val = prev_by_cat.get(cat["name"], 0.0)
        change_pct = ((cat["total"] - prev_val) / prev_val * 100) if prev_val > 0 else 0
        category_comparison.append(
            {
                "name": cat["name"],
                "total": cat["total"],
                "previous": round(prev_val, 2),
                "change_pct": round(change_pct, 1),
            }
        )

    savings_rate = 0.0
    if total_income > 0:
        savings_rate = ((total_income - total_expenses) / total_income) * 100

    mom_change = 0.0
    if previous_total > 0:
        mom_change = ((total_expenses - previous_total) / previous_total) * 100

    # Trend history (6 months) — single GROUP BY
    trend_start = add_months(target_start, -5).replace(day=1)
    trend_end = date(
        target_start.year, target_start.month, monthrange(target_start.year, target_start.month)[1]
    )
    # Una sola expresión compartida entre SELECT y GROUP BY: con psycopg v3 (server-side
    # binds) dos llamadas iguales generan dos parámetros distintos y Postgres rechaza el
    # GROUP BY porque no puede probar que sean la misma expresión.
    month_key = func.to_char(Expense.date, "YYYY-MM")
    trend_rows = (
        db.query(
            month_key,
            Expense.is_income,
            func.coalesce(func.sum(func.abs(converted)), 0.0),
        )
        .filter(
            Expense.user_id.in_(uid_list),
            Expense.date >= trend_start,
            Expense.date <= trend_end,
        )
        .group_by(month_key, Expense.is_income)
        .all()
    )
    trend_map: dict = {}
    for mkey, is_inc, tot in trend_rows:
        d = trend_map.setdefault(mkey, {"expenses": 0.0, "income": 0.0})
        d["income" if is_inc else "expenses"] = float(tot)
    trend_history = []
    for i in range(5, -1, -1):
        m_hist = add_months(target_start, -i)
        mkey = m_hist.strftime("%Y-%m")
        vals = trend_map.get(mkey, {"expenses": 0.0, "income": 0.0})
        trend_history.append(
            {
                "month": mkey,
                "expenses": round(vals["expenses"], 2),
                "income": round(vals["income"], 2),
            }
        )

    # Detail rows for current month (top-5, accounts/cards/tags, patterns).
    # Narrow window only; aggregates above already avoid full hydration.
    from sqlalchemy.orm import selectinload

    expenses = (
        db.query(Expense)
        .options(selectinload(Expense.tags))
        .filter(*month_filter, Expense.is_income == False)
        .all()
    )
    prev_expenses = (
        db.query(Expense)
        .options(selectinload(Expense.tags))
        .filter(*prev_filter, Expense.is_income == False)
        .all()
    )

    # Top 5 expenses (individual transactions) — top-N in Python over 1 month
    top_expenses = sorted(expenses, key=lambda e: abs(e.amount), reverse=True)[:5]
    top_expenses_data = []
    for e in top_expenses:
        cat_name, _ = _cat_label(e.category_id)
        top_expenses_data.append(
            {
                "date": e.date.strftime("%d/%m"),
                "description": (e.description or "")[:40],
                "amount": abs(e.amount),
                "currency": e.currency,
                "category": cat_name,
            }
        )

    # Accounts summary
    from app.models import Account, Card

    # Calculate previous month spending by account_id and card_id
    prev_by_account = defaultdict(float)
    prev_by_card = defaultdict(float)
    for e in prev_expenses:
        if e.is_income:
            continue
        if e.account_id:
            prev_by_account[e.account_id] += abs(to_ars(e, fallback))
        if e.card_id:
            prev_by_card[e.card_id] += abs(to_ars(e, fallback))

    accounts = db.query(Account).filter(Account.user_id.in_(uid_list)).all()
    accounts_summary = []
    for acc in accounts:
        acc_expenses = [e for e in expenses if e.account_id == acc.id and not e.is_income]
        acc_total = sum(abs(to_ars(e, fallback)) for e in acc_expenses)
        accounts_summary.append(
            {
                "name": acc.name,
                "type": acc.type,
                "total": round(acc_total, 2),
                "previous": round(prev_by_account.get(acc.id, 0), 2),
                "count": len(acc_expenses),
            }
        )
    accounts_summary.sort(key=lambda x: x["total"], reverse=True)

    # Cards summary
    cards = db.query(Card).filter(Card.user_id.in_(uid_list)).all()
    cards_summary = []
    for card in cards:
        card_expenses = [e for e in expenses if e.card_id == card.id and not e.is_income]
        card_total = sum(abs(to_ars(e, fallback)) for e in card_expenses)
        cards_summary.append(
            {
                "name": card.card_name,
                "bank": card.bank or "",
                "total": round(card_total, 2),
                "previous": round(prev_by_card.get(card.id, 0), 2),
                "count": len(card_expenses),
            }
        )
    cards_summary.sort(key=lambda x: x["total"], reverse=True)

    # Loans snapshot + payments made during the report month.
    from sqlalchemy.orm import selectinload

    from app.models import Loan, LoanPrepayment
    from app.services import loan_schedules
    from app.services import loans as loans_service

    loans = (
        db.query(Loan)
        .options(selectinload(Loan.installments))
        .filter(Loan.user_id.in_(uid_list), Loan.status == "active")
        .order_by(Loan.created_at.desc(), Loan.id.desc())
        .all()
    )

    uva_rate = None
    if any(loan.unit == "UVA" for loan in loans):
        try:
            uva_rate = loans_service.get_cached_uva_rate(db)
            if uva_rate is None:
                uva_rate = loans_service.get_uva_rate(db)
        except Exception:
            uva_rate = loans_service.get_cached_uva_rate(db)

    prepayment_rows = (
        db.query(LoanPrepayment, Loan)
        .join(Loan, Loan.id == LoanPrepayment.loan_id)
        .filter(
            Loan.user_id.in_(uid_list),
            LoanPrepayment.date >= target_start,
            LoanPrepayment.date <= target_end,
        )
        .order_by(LoanPrepayment.date.desc(), LoanPrepayment.id.desc())
        .all()
    )
    annulled_by_loan: dict[int, int] = {}
    prepayment_items = []
    for prepayment, prepayment_loan in prepayment_rows:
        impact = loans_service.prepayment_response(prepayment).get("impact")
        if impact:
            annulled = int(impact["remaining_installments_before"]) - int(
                impact["remaining_installments_after"]
            )
            annulled_by_loan.setdefault(prepayment_loan.id, annulled)
        amount_display = (
            _format_uva(float(prepayment.amount))
            if prepayment_loan.unit == "UVA"
            else format_money(float(prepayment.amount), "ARS")
        )
        prepayment_items.append(
            {
                "loan_id": prepayment_loan.id,
                "loan_type": LOAN_TYPE_LABELS.get(
                    prepayment_loan.type, prepayment_loan.type.title()
                ),
                "entity": prepayment_loan.entity,
                "unit": prepayment_loan.unit,
                "date": prepayment.date.strftime("%d/%m/%Y"),
                "amount": amount_display,
                "amount_ars": (
                    format_money(float(prepayment.amount_ars), "ARS")
                    if prepayment.amount_ars is not None
                    else None
                ),
                "fee": format_money(float(prepayment.fee), "ARS"),
                "strategy": prepayment.strategy,
                "impact": impact,
            }
        )

    loans_summary = []
    loans_total_debt_ars = 0.0
    loans_total_uva = 0.0
    loans_next_payment_ars = 0.0
    loans_paid_this_month_ars = 0.0
    for loan in loans:
        pending = sorted(
            (item for item in loan.installments if item.status == "pending"),
            key=lambda item: (item.due_date, item.number),
        )
        next_installment = pending[0] if pending else None
        payment = float(next_installment.amount) if next_installment else 0.0

        if loan.unit == "UVA":
            balance_ars = float(loan.current_balance) * float(uva_rate.value) if uva_rate else None
            payment_ars = payment * float(uva_rate.value) if uva_rate else None
            balance_display = _format_uva(float(loan.current_balance))
            payment_display = _format_uva(payment) if payment else "—"
            loans_total_uva += float(loan.current_balance)
        else:
            balance_ars = float(loan.current_balance)
            payment_ars = payment
            balance_display = format_money(balance_ars, "ARS")
            payment_display = format_money(payment, "ARS") if payment else "—"

        paid_this_month = 0.0
        for item in loan.installments:
            if item.status != "paid" or not item.paid_at:
                continue
            if not (target_start <= item.paid_at.date() <= target_end):
                continue
            if item.paid_amount_ars is not None:
                paid_this_month += float(item.paid_amount_ars)
            elif loan.unit == "UVA" and uva_rate is not None:
                paid_this_month += float(item.paid_amount or 0) * float(uva_rate.value)
            else:
                paid_this_month += float(item.paid_amount or item.amount or 0)

        if balance_ars is not None:
            loans_total_debt_ars += balance_ars
        if payment_ars is not None:
            loans_next_payment_ars += payment_ars
        loans_paid_this_month_ars += paid_this_month

        loans_summary.append(
            {
                "loan_id": loan.id,
                "type": LOAN_TYPE_LABELS.get(loan.type, loan.type.title()),
                "entity": loan.entity,
                "unit": loan.unit,
                "balance": balance_display,
                "balance_ars": (
                    format_money(balance_ars, "ARS") if balance_ars is not None else None
                ),
                "balance_ars_raw": round(balance_ars, 2) if balance_ars is not None else None,
                "balance_raw": float(loan.current_balance),
                "payment": payment_display,
                "payment_ars": (
                    format_money(payment_ars, "ARS") if payment_ars is not None else None
                ),
                "payment_ars_raw": round(payment_ars, 2) if payment_ars is not None else None,
                "payment_raw": payment,
                "next_due_date": (
                    next_installment.due_date.strftime("%d/%m/%Y") if next_installment else "—"
                ),
                "next_due_iso": (
                    next_installment.due_date.isoformat() if next_installment else None
                ),
                "term_total": loan.term_total,
                "contract_term_total": loan_schedules.contract_term_total(loan, db),
                "paid_installments": loan.paid_installments,
                "remaining_installments": len(pending),
                "annulled_installments": annulled_by_loan.get(loan.id, 0),
                "paid_this_month": format_money(paid_this_month, "ARS"),
                "paid_this_month_raw": round(paid_this_month, 2),
            }
        )

    next_payment_values = [
        row["payment_ars_raw"] for row in loans_summary if row["payment_ars_raw"] is not None
    ]
    next_payment_ars = min(next_payment_values) if next_payment_values else 0.0
    next_due_dates = [row["next_due_iso"] for row in loans_summary if row["next_due_iso"]]
    credits = {
        "active_count": len(loans_summary),
        "total_debt": round(loans_total_debt_ars, 2),
        "total_debt_display": format_money(loans_total_debt_ars, "ARS"),
        "pending_installments": sum(row["remaining_installments"] for row in loans_summary),
        "next_payment": round(next_payment_ars, 2),
        "next_payment_display": format_money(next_payment_ars, "ARS"),
        "next_due_date": min(next_due_dates) if next_due_dates else None,
        "loans": loans_summary,
        "prepayments": prepayment_items,
    }

    tags = db.query(Tag).filter(Tag.user_id.in_(uid_list)).all()
    tag_totals: dict[int, float] = {}
    tag_prev_totals: dict[int, float] = {}
    tag_counts: dict[int, int] = {}

    for e in expenses:
        for t in e.tags or []:
            if t.group_name == "categoria":
                continue
            tag_totals[t.id] = tag_totals.get(t.id, 0) + abs(to_ars(e, fallback))
            tag_counts[t.id] = tag_counts.get(t.id, 0) + 1
    for e in prev_expenses:
        for t in e.tags or []:
            if t.group_name == "categoria":
                continue
            tag_prev_totals[t.id] = tag_prev_totals.get(t.id, 0) + abs(to_ars(e, fallback))

    tags_summary = []
    for t in sorted(tags, key=lambda t: tag_totals.get(t.id, 0), reverse=True):
        if tag_totals.get(t.id, 0) > 0:
            tags_summary.append(
                {
                    "name": t.name,
                    "group": t.group_name,
                    "color": t.color,
                    "total": round(tag_totals.get(t.id, 0), 2),
                    "previous": round(tag_prev_totals.get(t.id, 0), 2),
                    "count": tag_counts.get(t.id, 0),
                }
            )
    untagged_total = sum(
        abs(to_ars(e, fallback))
        for e in expenses
        if not [t for t in (e.tags or []) if t.group_name != "categoria"] and not e.is_income
    )
    untagged_prev = sum(
        abs(to_ars(e, fallback))
        for e in prev_expenses
        if not [t for t in (e.tags or []) if t.group_name != "categoria"] and not e.is_income
    )
    untagged_count = sum(
        1
        for e in expenses
        if not [t for t in (e.tags or []) if t.group_name != "categoria"] and not e.is_income
    )
    if untagged_total > 0:
        tags_summary.append(
            {
                "name": "Sin tag",
                "color": "#94a3b8",
                "total": round(untagged_total, 2),
                "previous": round(untagged_prev, 2),
                "count": untagged_count,
            }
        )

    # Future installments
    from app.models import ScheduledExpense

    scheduled = (
        db.query(ScheduledExpense)
        .filter(
            ScheduledExpense.user_id.in_(uid_list),
            ScheduledExpense.status == "PENDING",
            ScheduledExpense.scheduled_date > target_end,
        )
        .order_by(ScheduledExpense.scheduled_date)
        .all()
    )
    future_installments_all = []
    future_by_month_map: defaultdict[str, FutureMonthEntry] = defaultdict(
        lambda: FutureMonthEntry(month="", total=0.0, count=0)
    )

    def _scheduled_ars(s) -> float:
        if (s.currency or "ARS") == "ARS":
            return abs(float(s.amount))
        rate = (fallback or {}).get("rate")
        return abs(float(s.amount)) * float(rate) if rate else 0.0

    for s in scheduled:
        amount = _scheduled_ars(s)
        future_installments_all.append(
            {
                "date": s.scheduled_date.strftime("%d/%m/%Y"),
                "description": (s.description or "")[:40],
                "amount": amount,
                "currency": "ARS",
            }
        )
        month_key = s.scheduled_date.strftime("%Y-%m")
        entry = future_by_month_map[month_key]
        entry["month"] = month_key
        entry["total"] += amount
        entry["count"] += 1

    future_installments = future_installments_all[:20]
    future_by_month = sorted(future_by_month_map.values(), key=lambda item: item["month"])

    # Daily spending pattern (which days of week have most spending)
    from collections import Counter

    DAY_NAMES = ["Lun", "Mar", "Mie", "Jue", "Vie", "Sab", "Dom"]
    day_totals = defaultdict(float)
    for e in expenses:
        if not e.is_income and e.date:
            day_totals[e.date.weekday()] += abs(to_ars(e, fallback))
    daily_pattern = [{"day": DAY_NAMES[d], "total": round(day_totals[d], 2)} for d in range(7)]

    # Category trends (which categories increased vs last month)
    category_trends = []
    for cat_id, cat_data in by_cat.items():
        cat_name = cat_data["name"]
        current_val = float(cat_data["total"])
        prev_val = float(prev_by_cat.get(cat_name, 0))
        if prev_val > 0:
            change_pct = ((current_val - prev_val) / prev_val) * 100
        elif current_val > 0:
            change_pct = 100.0  # New category
        else:
            change_pct = 0.0
        category_trends.append(
            {
                "name": cat_name,
                "current": round(current_val, 2),
                "previous": round(prev_val, 2),
                "change_pct": round(change_pct, 1),
                "trend": "up" if change_pct > 5 else "down" if change_pct < -5 else "stable",
            }
        )
    category_trends.sort(key=lambda x: abs(x["change_pct"]), reverse=True)

    # Payment method breakdown
    from app.models import Card

    cards_map = {c.id: c for c in db.query(Card).filter(Card.user_id.in_(uid_list)).all()}
    payment_methods = defaultdict(lambda: {"total": 0.0, "count": 0, "name": ""})
    for e in expenses:
        if e.is_income:
            continue
        if e.card_id and e.card_id in cards_map:
            card = cards_map[e.card_id]
            method = f"{card.bank or 'Tarjeta'} {card.card_name}"
        elif e.account_id:
            method = "Efectivo/Transferencia"
        else:
            method = "Otro"
        payment_methods[method]["total"] = float(payment_methods[method]["total"]) + abs(
            to_ars(e, fallback)
        )
        payment_methods[method]["count"] = int(payment_methods[method]["count"]) + 1
        payment_methods[method]["name"] = method
    payment_list = sorted(payment_methods.values(), key=lambda x: x["total"], reverse=True)

    # Investment data for right panel pie chart
    from app.models import Investment

    investments = db.query(Investment).filter(Investment.user_id.in_(uid_list)).all()
    inv_by_broker = defaultdict(float)
    for inv in investments:
        value = (inv.quantity or 0) * (inv.current_price or inv.avg_cost or 0)
        if value > 0:
            inv_by_broker[inv.broker or "Otro"] += value
    investment_list = [{"name": k, "total": round(v, 2)} for k, v in inv_by_broker.items() if v > 0]
    investment_list.sort(key=lambda x: x["total"], reverse=True)

    # Spending velocity (daily average)
    days_in_month = monthrange(y, m)[1]
    daily_avg = total_expenses / max(days_in_month, 1)

    # Previous month daily average for comparison
    prev_y, prev_m = prev_start.year, prev_start.month
    prev_days = monthrange(prev_y, prev_m)[1]
    prev_daily_avg = previous_total / max(prev_days, 1) if previous_total > 0 else 0

    velocity_data = {
        "current_daily": round(daily_avg, 2),
        "previous_daily": round(prev_daily_avg, 2),
    }

    # Recurring expenses (same description + amount, 2+ times)
    merchant_amounts = [
        (e.description.strip(), abs(to_ars(e, fallback))) for e in expenses if not e.is_income
    ]
    recurring_counter = Counter(merchant_amounts)
    recurring_list = [
        {"description": desc, "total": round(total, 2), "count": count}
        for (desc, total), count in recurring_counter.items()
        if count >= 2
    ]
    recurring_list.sort(key=lambda x: x["total"], reverse=True)

    # Weekend vs Weekday
    weekend_total = sum(
        abs(to_ars(e, fallback))
        for e in expenses
        if not e.is_income and e.date and e.date.weekday() >= 5
    )
    weekday_total = total_expenses - weekend_total
    weekend_data = {
        "weekend": round(weekend_total, 2),
        "weekday": round(weekday_total, 2),
    }

    # Budget data
    from app.models import Budget, BudgetEvent, BudgetGroup
    from app.services.budget_helpers import (
        get_avg_monthly_spending,
        get_spending_for_category,
        get_spending_for_event,
        get_spending_for_group,
    )

    uid_list = get_group_user_ids(user_id, db)
    year_int = int(month_str[:4])
    month_int = int(month_str[5:7])

    budgets = db.query(Budget).filter(Budget.user_id == user_id, Budget.is_active == True).all()
    budget_items = []
    total_budget = 0.0
    total_spent = 0.0
    for b in budgets:
        spent = get_spending_for_category(b.category_id, year_int, month_int, uid_list, db)
        pct = round((spent / b.amount * 100) if b.amount > 0 else 0, 1)
        avg = get_avg_monthly_spending(b.category_id, uid_list, db)
        cat = db.query(Category).filter(Category.id == b.category_id).first()
        status = "exceeded" if pct >= 100 else "warning" if pct >= 80 else "ok"
        budget_items.append(
            {
                "category_name": cat.name if cat else "Sin categoría",
                "budget_amount": b.amount,
                "spent": spent,
                "percentage": pct,
                "status": status,
                "avg_monthly": avg,
            }
        )
        total_budget += b.amount
        total_spent += spent

    budget_summary = {
        "total_budget": total_budget,
        "total_spent": total_spent,
        "total_percentage": round((total_spent / total_budget * 100) if total_budget > 0 else 0, 1),
    }

    # Deterministic novelty layer: the report compares against the previous
    # three closed months and only surfaces what changed.
    signals = build_signals(
        month_str,
        uid_list,
        db,
        budget_items=budget_items,
        recurring_expenses=None,
    )

    next_start = add_months(target_start, 1)
    next_end = date(
        next_start.year, next_start.month, monthrange(next_start.year, next_start.month)[1]
    )
    has_education = any(
        "educ" in str(category.get("name", "")).lower() for category in all_categories
    ) or any(
        "educ" in str(tag.get("name", "")).lower() or tag.get("group") == "educacion"
        for tag in tags_summary
    )
    next_events = seasonal_events(next_start, next_end, has_education=has_education)
    next_events = sorted(
        next_events,
        key=lambda event: (-int(event["weight"]), event["date"]),
    )[:4]
    next_events.sort(key=lambda event: event["date"])
    suggested_reserve = _suggested_reserve(signals["compare_3m"])
    next_month = {
        "month": next_start.strftime("%Y-%m"),
        "events": next_events,
        "suggested_reserve": suggested_reserve,
        "suggested_reserve_display": (
            format_money(suggested_reserve, "ARS") if suggested_reserve else None
        ),
    }

    # Evidence-based report context (budget as context, no questionnaires)
    from app.services.report_context import (
        build_budget_vs_real_lines,
        format_compra_mensual_lines,
        get_report_context,
        monthly_prompt_rules,
    )

    ref_today = date.today()
    ctx_end = target_start
    if target_start.year == ref_today.year and target_start.month == ref_today.month:
        # Current (partial) month must not count as a window month
        ctx_end = add_months(target_start, -1)
    report_ctx = get_report_context(uid_list, db, ctx_end)
    budget_vs_real_lines = build_budget_vs_real_lines(budget_items)
    compra_mensual_lines = format_compra_mensual_lines(report_ctx["compras_mensuales"])
    limited_history = report_ctx["limited"]

    # LLM analysis
    analysis = None

    from app.services.llm import LLMMessage, get_client, is_configured

    if is_configured():
        try:
            today = date.today()
            trend_lines = []
            for t in trend_history:
                trend_lines.append(
                    f"  {t['month']}: gastos={format_money(t['expenses'], 'ARS')}, ingresos={format_money(t['income'], 'ARS')}"
                )

            cat_lines = []
            for cat in all_categories[:8]:
                cat_lines.append(
                    f"  - {cat['name']}: {format_money(cat['total'], 'ARS')} ({cat['count']} transacciones)"
                )

            comp_lines = []
            for c in category_comparison:
                comp_lines.append(
                    f"  - {c['name']}: actual={format_money(c['total'], 'ARS')}, anterior={format_money(c['previous'], 'ARS')}, cambio={c['change_pct']:+.1f}%"
                )

            expense_lines = []
            for e in top_expenses_data:
                expense_lines.append(
                    f"  - {e['date']} {e['description']}: {format_money(e['amount'], e['currency'])} ({e['category']})"
                )

            account_lines = []
            for a in accounts_summary:
                if a["total"] > 0:
                    account_lines.append(
                        f"  - {a['name']} ({a['type']}): {format_money(a['total'], 'ARS')} ({a['count']} transacciones)"
                    )

            card_lines = []
            for c in cards_summary:
                if c["total"] > 0:
                    card_lines.append(
                        f"  - {c['name']} {c['bank']}: {format_money(c['total'], 'ARS')} ({c['count']} transacciones)"
                    )

            future_lines = []
            for fi in future_installments[:5]:
                future_lines.append(
                    f"  - {fi['date']}: {fi['description']} {format_money(fi['amount'], 'ARS')}"
                )

            loan_lines = []
            for loan in loans_summary[:10]:
                loan_lines.append(
                    f"  - {loan['type']} {loan['entity']}: saldo={loan['balance']} "
                    f"({loan['balance_ars'] or 'sin valuación ARS'}), "
                    f"cuota={loan['payment']} ({loan['payment_ars'] or 'sin valuación ARS'}), "
                    f"próximo={loan['next_due_date']}, pagado este mes={loan['paid_this_month']}"
                )

            cuenta_summary = [t for t in tags_summary if t.get("group") in ("cuenta", "tarjeta")]

            signal_lines = [f"  - {signal['message']}" for signal in signals["signals"]] or [
                "  Sin novedades"
            ]
            next_month_lines = [
                f"  - {event['date']}: {event['name']} — {event['note']}"
                for event in next_month["events"]
            ] or ["  Sin eventos"]

            llm_context = f"""RESUMEN MENSUAL - {MONTHS_ES[m]} {y}

RESUMEN:
- Gastos totales: {format_money(total_expenses, "ARS")}
- Ingresos totales: {format_money(total_income, "ARS")}
- Tasa de ahorro: {savings_rate:.1f}%
- Transacciones: {count}
- Variacion vs mes anterior: {mom_change:+.1f}%
- Gastos mismo mes ano anterior: {format_money(last_year_total, "ARS")}

TOP CATEGORIAS:
{chr(10).join(cat_lines) or "  Sin datos"}

COMPARATIVA vs MES ANTERIOR:
{chr(10).join(comp_lines) or "  Sin datos"}

MAYORES GASTOS:
{chr(10).join(expense_lines) or "  Sin datos"}

CUENTAS:
{chr(10).join(account_lines) or "  Sin datos"}

TARJETAS:
{chr(10).join(card_lines) or "  Sin datos"}

CRÉDITOS:
{chr(10).join(loan_lines) or "  Sin datos"}
- Deuda total: {format_money(loans_total_debt_ars, "ARS")}
- Próximas cuotas: {format_money(loans_next_payment_ars, "ARS")}
- Pagado este mes: {format_money(loans_paid_this_month_ars, "ARS")}

CUENTAS:
{chr(10).join([f"  {t['name']}: {format_money(t['total'], 'ARS')} ({t['count']} gastos)" for t in cuenta_summary[:10]]) or "  Sin datos"}

OTROS TAGS:
{chr(10).join([f"  {t['name']}: {format_money(t['total'], 'ARS')} ({t['count']} gastos)" for t in [t for t in tags_summary if t.get("group") not in ("cuenta",)][:10]]) or "  Sin datos"}

CUOTAS FUTURAS ({len(future_installments)} cuotas, {format_money(sum(fi["amount"] for fi in future_installments), "ARS")} total):
{chr(10).join(future_lines) or "  Sin cuotas futuras"}

BUDGET VS REAL (presupuesto contra media 3m):
{chr(10).join(budget_vs_real_lines) or "  Sin presupuestos"}

COMPRA MENSUAL DETECTADA:
{chr(10).join(compra_mensual_lines) or "  Sin patrón mensual (evidencia insuficiente o sin repetición)"}

EVIDENCIA HISTORIAL: {report_ctx["history_months"]} meses con datos

NOVEDADES VS 3 MESES:
{chr(10).join(signal_lines)}

PROXIMO MES:
{chr(10).join(next_month_lines)}

HISTORIAL (6 meses):
{chr(10).join(trend_lines)}

Fecha: {today.isoformat()}"""

            prompt = """Sos un analista financiero personal. Devolve UNICAMENTE JSON valido:
{
  "resume": "<lectura del mes en 2 o 3 párrafos cortos, 70-110 palabras en total. Contá qué pasó, qué cambió frente al mes anterior y qué mirar. Priorizá 2 o 3 hechos; no enumeres todas las categorías, medios de pago, cuentas ni cuotas.>",
  "highlights": ["<highlight 1>", "<highlight 2>", "<highlight 3>"],
  "concern": "<preocupacion o null>",
  "alerts": ["<alerta critica o null, ej: gasto excesivo en X>"],
  "flags": ["<bandera de atencion o null, ej: tendencia preocupante en Y>"],
  "tip": "<consejo concreto de ahorro>",
  "next_month_suggestion": "<sugerencia especifica para el proximo mes>",
  "hbar_notes": "<nota breve sobre la comparativa de gastos corriente vs anterior, 1 linea>",
  "vbar_notes": "<nota breve sobre la distribucion por categorias y cual cambio mas, 1 linea>",
  "heatmap_notes": "<nota breve sobre que cuenta/tarjeta gasto mas, 1 linea>",
  "cuotas_notes": "<nota breve sobre impacto de cuotas futuras, 1 linea>"
}
Sé especifico con numeros. Español, claro, amigable. Sin emojis.
El resume debe ser una lectura breve y humana: 2-3 párrafos de 2-3 oraciones. No uses listas dentro del resume ni repitas los highlights; el detalle ya está en las otras secciones.
Usa alerts para gastos criticos o inusuales.
Usa flags para tendencias preocupantes a monitorear.
No repitas recomendaciones genéricas: priorizá las novedades de 3 meses.
No inventes fechas, feriados ni montos; usá solo el contexto provisto."""

            prompt = prompt + "\n" + monthly_prompt_rules(limited_history)

            raw_text = (
                get_client()
                .complete(
                    [LLMMessage(role="user", text=llm_context)],
                    feature="monthly_report",
                    system=prompt,
                    json_mode=True,
                )
                .text.strip()
            )
            logger.debug(f"[MONTHLY REPORT] LLM raw response ({len(raw_text)} chars)")
            # Print last 500 chars to see what's after the JSON
            logger.debug(f"[MONTHLY REPORT] Last 500 chars: {raw_text[-500:]}")
            # Also logger.debug first 200 chars
            logger.debug(f"[MONTHLY REPORT] First 200 chars: {raw_text[:200]}")

            analysis = None
            # Strategy 1: Direct parse
            try:
                analysis = json.loads(raw_text)
                logger.debug("[MONTHLY REPORT] Strategy 1 (direct) succeeded")
            except json.JSONDecodeError as e:
                logger.debug(f"[MONTHLY REPORT] Strategy 1 failed: {e}")

            # Strategy 2: Extract from markdown code blocks
            if analysis is None:
                for marker in ["```json", "```"]:
                    if marker in raw_text:
                        try:
                            extracted = raw_text.split(marker)[1].split("```")[0].strip()
                            analysis = json.loads(extracted)
                            logger.debug("[MONTHLY REPORT] Strategy 2 (markdown) succeeded")
                            break
                        except (json.JSONDecodeError, IndexError) as e:
                            logger.debug(f"[MONTHLY REPORT] Strategy 2 failed: {e}")

            # Strategy 3: Find first { ... } block
            if analysis is None:
                try:
                    start = raw_text.find("{")
                    end = raw_text.rfind("}") + 1
                    if start >= 0 and end > start:
                        snippet = raw_text[start:end]
                        logger.debug(
                            f"[MONTHLY REPORT] Strategy 3 snippet ({len(snippet)} chars): {snippet[:100]}..."
                        )
                        analysis = json.loads(snippet)
                        logger.debug("[MONTHLY REPORT] Strategy 3 (find braces) succeeded")
                except json.JSONDecodeError as e:
                    logger.debug(f"[MONTHLY REPORT] Strategy 3 failed: {e}")

            # Strategy 4: Clean and retry
            if analysis is None:
                try:
                    cleaned = raw_text.strip()
                    if cleaned.startswith("```"):
                        lines = cleaned.split("\n")
                        cleaned = "\n".join(
                            lines[1:-1] if lines[-1].strip() == "```" else lines[1:]
                        )
                    cleaned = cleaned.strip()
                    # Find the last closing brace and truncate
                    last_brace = cleaned.rfind("}")
                    if last_brace > 0:
                        cleaned = cleaned[: last_brace + 1]
                    analysis = json.loads(cleaned)
                    logger.debug("[MONTHLY REPORT] Strategy 4 (clean) succeeded")
                except json.JSONDecodeError as e:
                    logger.debug(f"[MONTHLY REPORT] Strategy 4 failed: {e}")

            # Strategy 5: Fix common JSON issues (missing commas, trailing commas)
            if analysis is None:
                try:
                    cleaned = raw_text.strip()
                    if cleaned.startswith("```"):
                        lines = cleaned.split("\n")
                        cleaned = "\n".join(
                            lines[1:-1] if lines[-1].strip() == "```" else lines[1:]
                        )
                    cleaned = cleaned.strip()
                    # Find the last valid closing brace and truncate everything after
                    last_brace = cleaned.rfind("}")
                    if last_brace > 0:
                        cleaned = cleaned[: last_brace + 1]
                    # Remove any characters between closing quote and comma/brace
                    # This handles cases like: "text"\n}\n -> "text"}
                    cleaned = re.sub(r'"\s*\n\s*([,\}])', r'"\1', cleaned)
                    # Fix missing commas between JSON key-value pairs
                    # Match: "value"\n  "key"  ->  "value",\n  "key"
                    cleaned = re.sub(r'(".*?")\s*\n(\s*")', r"\1,\n\2", cleaned)
                    # Fix missing commas after arrays/objects
                    cleaned = re.sub(r'(\])\s*\n(\s*")', r"\1,\n\2", cleaned)
                    cleaned = re.sub(r'(\})\s*\n(\s*")', r"\1,\n\2", cleaned)
                    # Remove trailing commas before closing braces
                    cleaned = re.sub(r",\s*}", "}", cleaned)
                    cleaned = re.sub(r",\s*]", "]", cleaned)
                    analysis = json.loads(cleaned)
                    logger.debug("[MONTHLY REPORT] Strategy 5 (fix JSON) succeeded")
                except json.JSONDecodeError as e:
                    logger.debug(f"[MONTHLY REPORT] All JSON strategies failed: {e}")
                    analysis = None

            # Strategy 6: Try to find and fix missing commas using error position
            if analysis is None:
                try:
                    cleaned = raw_text.strip()
                    if cleaned.startswith("```"):
                        lines = cleaned.split("\n")
                        cleaned = "\n".join(
                            lines[1:-1] if lines[-1].strip() == "```" else lines[1:]
                        )
                    cleaned = cleaned.strip()
                    last_brace = cleaned.rfind("}")
                    if last_brace > 0:
                        cleaned = cleaned[: last_brace + 1]
                    # Try multiple times to fix missing commas
                    for _ in range(5):
                        try:
                            json.loads(cleaned)
                            break
                        except json.JSONDecodeError as e:
                            if e.pos and e.pos < len(cleaned):
                                # Insert comma at error position
                                cleaned = cleaned[: e.pos] + "," + cleaned[e.pos :]
                            else:
                                break
                    analysis = json.loads(cleaned)
                    logger.debug("[MONTHLY REPORT] Strategy 6 (positional fix) succeeded")
                except (json.JSONDecodeError, Exception) as e:
                    logger.debug(f"[MONTHLY REPORT] Strategy 6 failed: {e}")
                    analysis = None

            # Strategy 7: Aggressively clean trailing garbage after last closing brace
            if analysis is None:
                try:
                    cleaned = raw_text.strip()
                    if cleaned.startswith("```"):
                        lines = cleaned.split("\n")
                        cleaned = "\n".join(
                            lines[1:-1] if lines[-1].strip() == "```" else lines[1:]
                        )
                    cleaned = cleaned.strip()
                    # Find the last } that could be the end of a valid JSON object
                    # Look for pattern: }\n or } at end of string
                    last_valid = cleaned.rfind("}\n")
                    if last_valid < 0:
                        last_valid = cleaned.rfind("}\r\n")
                    if last_valid < 0:
                        last_valid = cleaned.rfind("}")
                    if last_valid > 0:
                        cleaned = cleaned[: last_valid + 1]
                    # Remove any trailing whitespace/newlines
                    cleaned = cleaned.strip()
                    # Fix common trailing issues: extra quotes, dots, etc.
                    cleaned = re.sub(r'["\']*\s*$', "", cleaned)
                    # Ensure it ends with }
                    if not cleaned.endswith("}"):
                        cleaned += "}"
                    analysis = json.loads(cleaned)
                    logger.debug("[MONTHLY REPORT] Strategy 7 (aggressive clean) succeeded")
                except (json.JSONDecodeError, Exception) as e:
                    logger.debug(f"[MONTHLY REPORT] Strategy 7 failed: {e}")
                    analysis = None
        except Exception as e:
            logger.warning(f"[MONTHLY REPORT] LLM analysis failed: {e}")
            analysis = None

    if analysis is None:
        logger.info(
            "[MONTHLY REPORT] LLM analysis unavailable for user, generating report without it"
        )
        analysis = {
            "summary": "Análisis LLM no disponible.",
            "tip": "",
            "top_category_comment": "",
            "savings_comment": "",
            "trend_comment": "",
        }

    # Budget groups (50/30/20)
    budget_groups = (
        db.query(BudgetGroup)
        .filter(BudgetGroup.user_id == user_id, BudgetGroup.is_active == True)
        .all()
    )
    budget_group_items = []
    for bg in budget_groups:
        group_spent = get_spending_for_group(bg.name, year_int, month_int, uid_list, db)
        budget_group_items.append(
            {
                "name": bg.display_name,
                "percentage": bg.percentage,
                "amount": bg.amount,
                "spent": group_spent,
            }
        )

    # Budget events
    month_start = date(year_int, month_int, 1)
    month_end = date(year_int, month_int, 28)  # approximate
    events = (
        db.query(BudgetEvent)
        .filter(
            BudgetEvent.user_id == user_id,
            BudgetEvent.is_active == True,
            BudgetEvent.start_date <= month_end,
            BudgetEvent.end_date >= month_start,
        )
        .all()
    )
    budget_event_items = []
    for ev in events:
        ev_cats = json.loads(ev.categories or "[]")
        ev_spent = get_spending_for_event(ev_cats, ev.start_date, ev.end_date, uid_list, db)
        budget_event_items.append(
            {
                "name": ev.name,
                "total_amount": ev.total_amount,
                "spent": ev_spent,
                "remaining": ev.total_amount - ev_spent,
                "start_date": ev.start_date.strftime("%d/%m"),
                "end_date": ev.end_date.strftime("%d/%m"),
            }
        )

    # Subscription analysis - using recurring_expense_id field
    from app.models import ScheduledExpense

    # 1. Executed scheduled expenses last month (installments)
    executed_last_month = (
        db.query(ScheduledExpense)
        .filter(
            ScheduledExpense.user_id.in_(uid_list),
            ScheduledExpense.status == "EXECUTED",
            ScheduledExpense.executed_at >= target_start,
            ScheduledExpense.executed_at <= target_end,
        )
        .order_by(ScheduledExpense.executed_at)
        .all()
    )

    executed_installments = []
    executed_installments_total = 0.0
    for s in executed_last_month:
        installment_info = (
            f"{s.installment_number}/{s.installment_total}"
            if s.installment_number and s.installment_total
            else "-"
        )
        executed_installments.append(
            {
                "date": s.executed_at.strftime("%d/%m") if s.executed_at else "",
                "description": (s.description or "")[:35],
                "amount": abs(s.amount),
                "installment_info": installment_info,
            }
        )
        executed_installments_total += abs(s.amount)

    # 2. Recurring expenses that occurred this month (linked via recurring_expense_id)
    recurring_expenses_this_month = [
        e for e in expenses if e.recurring_expense_id is not None and not e.is_income
    ]

    # Build summary grouped by description
    recurring_summary = {}
    for exp in recurring_expenses_this_month:
        key = (exp.description or "").strip()
        if key not in recurring_summary:
            recurring_summary[key] = {"description": key, "amount": 0.0}
        recurring_summary[key]["amount"] += abs(exp.amount)

    recurring_list = sorted(
        recurring_summary.values(),
        key=lambda x: x["amount"],
        reverse=True,
    )
    recurring_total = sum(r["amount"] for r in recurring_list)

    return {
        "version": 2,
        "month": month_str,
        "total_expenses": total_expenses,
        "total_income": total_income,
        "savings_rate": round(savings_rate, 1),
        "expense_count": count,
        "all_categories": all_categories,
        "top_categories": top_categories,
        "category_comparison": category_comparison,
        "previous_total": previous_total,
        "previous_income": previous_income,
        "last_year_total": last_year_total,
        "last_year_income": last_year_income,
        "mom_change": round(mom_change, 1),
        "trend_history": trend_history,
        "top_expenses": top_expenses_data,
        "accounts_summary": accounts_summary,
        "cards_summary": cards_summary,
        "loans_summary": loans_summary,
        "loans_count": len(loans_summary),
        "loans_total_debt": format_money(loans_total_debt_ars, "ARS"),
        "loans_total_debt_raw": round(loans_total_debt_ars, 2),
        "loans_total_uva": _format_uva(loans_total_uva) if loans_total_uva else None,
        "loans_next_payment": format_money(loans_next_payment_ars, "ARS"),
        "loans_next_payment_raw": round(loans_next_payment_ars, 2),
        "loans_paid_this_month": format_money(loans_paid_this_month_ars, "ARS"),
        "loans_paid_this_month_raw": round(loans_paid_this_month_ars, 2),
        "loans_has_data": bool(loans_summary),
        "tags_summary": tags_summary,
        "cuenta_summary": [t for t in tags_summary if t.get("group") in ("cuenta", "tarjeta")],
        "future_installments": future_installments,
        "future_by_month": future_by_month,
        "future_installments_count": len(future_installments_all),
        "future_installments_total": round(sum(fi["amount"] for fi in future_installments_all), 2),
        "daily_pattern": daily_pattern,
        "category_trends": category_trends,
        "payment_methods": payment_list,
        "investments": investment_list,
        "velocity_data": velocity_data,
        "recurring_expenses": recurring_list,
        "recurring_expense_count": len(recurring_list),
        "recurring_expense_total": recurring_total,
        "weekend_data": weekend_data,
        "analysis": analysis,
        "budgets": budget_items,
        "budget_summary": budget_summary,
        "budget_groups": budget_group_items,
        "budget_events": budget_event_items,
        "compra_mensual": report_ctx["compras_mensuales"],
        "history_months": report_ctx["history_months"],
        "limited_history": limited_history,
        "budget_vs_real": budget_vs_real_lines,
        "novelty": signals["novelty"],
        "signals": signals["signals"],
        "compare_3m": signals["compare_3m"],
        "baseline_months": signals["baseline_months"],
        "next_month": next_month,
        "credits": credits,
    }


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
