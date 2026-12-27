"""Assemble the monthly report payload from the database.

The Celery task in ``app.tasks.monthly_report`` owns state transitions and
notifications; this service owns report data assembly. Pure calculations and
row reductions live in ``app.domain.reports`` and are covered by declarative
domain specs.
"""

from __future__ import annotations

import json
import logging
from calendar import monthrange
from collections import defaultdict
from dataclasses import dataclass
from datetime import date
from typing import Any

from sqlalchemy import func
from sqlalchemy.orm import selectinload

from app.domain.money import format_money
from app.domain.reports.categories import resolve_category_label
from app.domain.reports.formatting import (
    format_uva,
    loan_type_label,
    suggested_reserve,
)
from app.domain.reports.metrics import (
    build_velocity_data,
    build_weekend_data,
    percent_change,
    savings_rate,
)
from app.domain.reports.summaries import (
    build_budget_section,
    build_category_comparison,
    build_category_trends,
    build_daily_pattern,
    build_future_installments,
    build_recurring_subscription_summary,
    build_top_expenses,
    build_trend_history,
)
from app.models import (
    Account,
    BudgetEvent,
    Card,
    Category,
    Expense,
    Investment,
    Loan,
    LoanPrepayment,
    ScheduledExpense,
    Tag,
)
from app.services import loan_schedules
from app.services import loans as loans_service
from app.services.access import scoped_user_ids_for
from app.services.aggregation import ars_amount_expression, to_ars
from app.services.aggregation import fallback_rate as resolve_fallback_rate
from app.services.date_utils import add_months
from app.services.monthly_report_analysis import generate_analysis
from app.services.report_signals import build_signals
from app.services.seasonal_calendar import seasonal_events

logger = logging.getLogger(__name__)


@dataclass
class _ReportContext:
    user_id: int
    month_str: str
    y: int
    m: int
    target_start: date
    target_end: date
    uid_list: list[int]
    converted: Any
    fallback: Any
    total_expenses: float
    total_income: float
    count: int
    categories: dict[int, dict]


@dataclass
class _CategorySection:
    all_categories: list[dict]
    top_categories: list[dict]
    category_values: list[dict]
    category_comparison: list[dict]
    previous_total: float
    previous_income: float
    last_year_total: float
    last_year_income: float
    prev_by_cat: dict[str, float]
    prev_start: date
    prev_end: date


@dataclass
class _LoanSection:
    loans_summary: list[dict]
    prepayment_items: list[dict]
    credits: dict
    total_debt_ars: float
    total_uva: float
    next_payment_ars: float
    paid_this_month_ars: float


def _category_record(category: Any) -> dict:
    return {
        "name": category.name,
        "color": category.color,
        "parent_id": category.parent_id,
        "user_id": category.user_id,
    }


def _category_label(ctx: _ReportContext, category_id: int | None) -> tuple[str, str]:
    resolved = resolve_category_label(category_id, ctx.categories)
    return resolved["name"], resolved["color"]


def _expense_period_filter(user_ids: list[int], start: date, end: date) -> list:
    return [
        Expense.user_id.in_(user_ids),
        Expense.date >= start,
        Expense.date <= end,
    ]


def _load_context(user_id: int, month_str: str, db) -> _ReportContext:
    y, m = int(month_str[:4]), int(month_str[5:7])
    target_start = date(y, m, 1)
    target_end = date(y, m, monthrange(y, m)[1])

    uid_list = scoped_user_ids_for(user_id, db)
    month_filter = _expense_period_filter(uid_list, target_start, target_end)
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
    categories = {c.id: _category_record(c) for c in cats}
    parent_ids = {c.parent_id for c in cats if c.parent_id}
    if parent_ids:
        for parent in db.query(Category).filter(Category.id.in_(parent_ids)).all():
            categories[parent.id] = _category_record(parent)

    return _ReportContext(
        user_id=user_id,
        month_str=month_str,
        y=y,
        m=m,
        target_start=target_start,
        target_end=target_end,
        uid_list=uid_list,
        converted=converted,
        fallback=fallback,
        total_expenses=total_expenses,
        total_income=total_income,
        count=count,
        categories=categories,
    )


def _build_categories(ctx: _ReportContext, db) -> _CategorySection:
    month_filter = _expense_period_filter(ctx.uid_list, ctx.target_start, ctx.target_end)
    cat_rows = (
        db.query(
            Expense.category_id,
            func.coalesce(func.sum(func.abs(ctx.converted)), 0.0),
            func.count(Expense.id),
        )
        .filter(*month_filter, Expense.is_income == False)
        .group_by(Expense.category_id)
        .all()
    )
    by_cat = defaultdict(lambda: {"total": 0.0, "count": 0, "name": "", "color": ""})
    for cat_id, cat_total, cat_count in cat_rows:
        name, color = _category_label(ctx, cat_id)
        by_cat[cat_id or 0]["total"] = float(cat_total)
        by_cat[cat_id or 0]["count"] = cat_count
        by_cat[cat_id or 0]["name"] = name
        by_cat[cat_id or 0]["color"] = color

    all_categories = sorted(by_cat.values(), key=lambda x: x["total"], reverse=True)
    top_categories = all_categories[:5]

    # Previous month for comparison — SQL scalars (no row hydration)
    prev_start = add_months(ctx.target_start, -1)
    prev_end = date(
        prev_start.year, prev_start.month, monthrange(prev_start.year, prev_start.month)[1]
    )
    prev_filter = _expense_period_filter(ctx.uid_list, prev_start, prev_end)
    previous_total = (
        db.query(func.coalesce(func.sum(func.abs(ctx.converted)), 0.0))
        .filter(*prev_filter, Expense.is_income == False)
        .scalar()
    )
    previous_income = (
        db.query(func.coalesce(func.sum(func.abs(ctx.converted)), 0.0))
        .filter(*prev_filter, Expense.is_income == True)
        .scalar()
    )

    # Same month last year for comparison — SQL scalars
    last_year_start = date(ctx.y - 1, ctx.m, 1)
    last_year_end = date(ctx.y - 1, ctx.m, monthrange(ctx.y - 1, ctx.m)[1])
    ly_filter = _expense_period_filter(ctx.uid_list, last_year_start, last_year_end)
    last_year_total = (
        db.query(func.coalesce(func.sum(func.abs(ctx.converted)), 0.0))
        .filter(*ly_filter, Expense.is_income == False)
        .scalar()
    )
    last_year_income = (
        db.query(func.coalesce(func.sum(func.abs(ctx.converted)), 0.0))
        .filter(*ly_filter, Expense.is_income == True)
        .scalar()
    )

    # Category comparison vs last month — SQL grouped
    prev_cat_rows = (
        db.query(
            Expense.category_id,
            func.coalesce(func.sum(func.abs(ctx.converted)), 0.0),
        )
        .filter(*prev_filter, Expense.is_income == False)
        .group_by(Expense.category_id)
        .all()
    )
    prev_by_cat: defaultdict[str, float] = defaultdict(float)
    for cat_id, cat_total in prev_cat_rows:
        name, _ = _category_label(ctx, cat_id)
        prev_by_cat[name] += float(cat_total)

    category_comparison = build_category_comparison(all_categories, prev_by_cat)
    return _CategorySection(
        all_categories=all_categories,
        top_categories=top_categories,
        category_values=list(by_cat.values()),
        category_comparison=category_comparison,
        previous_total=previous_total,
        previous_income=previous_income,
        last_year_total=last_year_total,
        last_year_income=last_year_income,
        prev_by_cat=prev_by_cat,
        prev_start=prev_start,
        prev_end=prev_end,
    )


def _build_trend_history(ctx: _ReportContext, db) -> list[dict]:
    # Trend history (6 months) — single GROUP BY
    trend_start = add_months(ctx.target_start, -5).replace(day=1)
    trend_end = date(
        ctx.target_start.year,
        ctx.target_start.month,
        monthrange(ctx.target_start.year, ctx.target_start.month)[1],
    )
    # Una sola expresión compartida entre SELECT y GROUP BY: con psycopg v3 (server-side
    # binds) dos llamadas iguales generan dos parámetros distintos y Postgres rechaza el
    # GROUP BY porque no puede probar que sean la misma expresión.
    month_key = func.to_char(Expense.date, "YYYY-MM")
    trend_rows = (
        db.query(
            month_key,
            Expense.is_income,
            func.coalesce(func.sum(func.abs(ctx.converted)), 0.0),
        )
        .filter(
            Expense.user_id.in_(ctx.uid_list),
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
    month_keys = [add_months(ctx.target_start, -i).strftime("%Y-%m") for i in range(5, -1, -1)]
    return build_trend_history(month_keys, trend_map)


def _load_expenses(
    ctx: _ReportContext,
    db,
    prev_start: date,
    prev_end: date,
) -> tuple[list, list]:
    # Detail rows for current month (top-5, accounts/cards/tags, patterns).
    # Narrow window only; aggregates above already avoid full hydration.
    expenses = (
        db.query(Expense)
        .options(selectinload(Expense.tags))
        .filter(
            *_expense_period_filter(ctx.uid_list, ctx.target_start, ctx.target_end),
            Expense.is_income == False,
        )
        .all()
    )
    prev_expenses = (
        db.query(Expense)
        .options(selectinload(Expense.tags))
        .filter(
            *_expense_period_filter(ctx.uid_list, prev_start, prev_end),
            Expense.is_income == False,
        )
        .all()
    )
    return expenses, prev_expenses


def _build_top_expenses_section(ctx: _ReportContext, expenses: list) -> list[dict]:
    rows = [
        {
            "date": expense.date,
            "description": expense.description,
            "amount": expense.amount,
            "currency": expense.currency,
            "category": _category_label(ctx, expense.category_id)[0],
        }
        for expense in expenses
    ]
    return build_top_expenses(rows)


def _build_accounts_summary(
    ctx: _ReportContext, db, expenses: list, prev_expenses: list
) -> list[dict]:
    fallback = ctx.fallback
    # Calculate previous month spending by account_id
    prev_by_account = defaultdict(float)
    for expense in prev_expenses:
        if expense.is_income:
            continue
        if expense.account_id:
            prev_by_account[expense.account_id] += abs(to_ars(expense, fallback))

    accounts = db.query(Account).filter(Account.user_id.in_(ctx.uid_list)).all()
    accounts_summary = []
    for account in accounts:
        acc_expenses = [
            expense
            for expense in expenses
            if expense.account_id == account.id and not expense.is_income
        ]
        acc_total = sum(abs(to_ars(expense, fallback)) for expense in acc_expenses)
        accounts_summary.append(
            {
                "name": account.name,
                "type": account.type,
                "total": round(acc_total, 2),
                "previous": round(prev_by_account.get(account.id, 0), 2),
                "count": len(acc_expenses),
            }
        )
    accounts_summary.sort(key=lambda x: x["total"], reverse=True)
    return accounts_summary


def _build_cards_summary(
    ctx: _ReportContext, db, expenses: list, prev_expenses: list
) -> list[dict]:
    fallback = ctx.fallback
    # Calculate previous month spending by card_id
    prev_by_card = defaultdict(float)
    for expense in prev_expenses:
        if expense.is_income:
            continue
        if expense.card_id:
            prev_by_card[expense.card_id] += abs(to_ars(expense, fallback))

    cards = db.query(Card).filter(Card.user_id.in_(ctx.uid_list)).all()
    cards_summary = []
    for card in cards:
        card_expenses = [
            expense for expense in expenses if expense.card_id == card.id and not expense.is_income
        ]
        card_total = sum(abs(to_ars(expense, fallback)) for expense in card_expenses)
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
    return cards_summary


def _load_loans(db, uid_list: list[int]) -> tuple[list, Any]:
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
        except Exception as exc:
            logger.warning("[MONTHLY REPORT] Could not fetch UVA rate: %s", exc)
            uva_rate = loans_service.get_cached_uva_rate(db)
    return loans, uva_rate


def _build_prepayment_items(
    ctx: _ReportContext,
    db,
    uva_rate: Any,
) -> tuple[dict[int, int], list[dict]]:
    prepayment_rows = (
        db.query(LoanPrepayment, Loan)
        .join(Loan, Loan.id == LoanPrepayment.loan_id)
        .filter(
            Loan.user_id.in_(ctx.uid_list),
            LoanPrepayment.date >= ctx.target_start,
            LoanPrepayment.date <= ctx.target_end,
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
            format_uva(float(prepayment.amount))
            if prepayment_loan.unit == "UVA"
            else format_money(float(prepayment.amount), "ARS")
        )
        prepayment_items.append(
            {
                "loan_id": prepayment_loan.id,
                "loan_type": loan_type_label(prepayment_loan.type),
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
    return annulled_by_loan, prepayment_items


def _build_loan_rows(
    ctx: _ReportContext,
    db,
    loans: list,
    uva_rate: Any,
    annulled_by_loan: dict[int, int],
) -> dict:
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
            balance_display = format_uva(float(loan.current_balance))
            payment_display = format_uva(payment) if payment else "—"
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
            if not (ctx.target_start <= item.paid_at.date() <= ctx.target_end):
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
                "type": loan_type_label(loan.type),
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
    return {
        "loans_summary": loans_summary,
        "total_debt_ars": loans_total_debt_ars,
        "total_uva": loans_total_uva,
        "next_payment_ars": loans_next_payment_ars,
        "paid_this_month_ars": loans_paid_this_month_ars,
    }


def _build_credits(
    loans_summary: list[dict],
    prepayment_items: list[dict],
    total_debt_ars: float,
) -> dict:
    next_payment_values = [
        row["payment_ars_raw"] for row in loans_summary if row["payment_ars_raw"] is not None
    ]
    next_payment_ars = min(next_payment_values) if next_payment_values else 0.0
    next_due_dates = [row["next_due_iso"] for row in loans_summary if row["next_due_iso"]]
    return {
        "active_count": len(loans_summary),
        "total_debt": round(total_debt_ars, 2),
        "total_debt_display": format_money(total_debt_ars, "ARS"),
        "pending_installments": sum(row["remaining_installments"] for row in loans_summary),
        "next_payment": round(next_payment_ars, 2),
        "next_payment_display": format_money(next_payment_ars, "ARS"),
        "next_due_date": min(next_due_dates) if next_due_dates else None,
        "loans": loans_summary,
        "prepayments": prepayment_items,
    }


def _build_loans_section(ctx: _ReportContext, db) -> _LoanSection:
    loans, uva_rate = _load_loans(db, ctx.uid_list)
    annulled_by_loan, prepayment_items = _build_prepayment_items(ctx, db, uva_rate)
    rows = _build_loan_rows(ctx, db, loans, uva_rate, annulled_by_loan)
    loans_summary = rows["loans_summary"]
    return _LoanSection(
        loans_summary=loans_summary,
        prepayment_items=prepayment_items,
        credits=_build_credits(
            loans_summary,
            prepayment_items,
            rows["total_debt_ars"],
        ),
        total_debt_ars=rows["total_debt_ars"],
        total_uva=rows["total_uva"],
        next_payment_ars=rows["next_payment_ars"],
        paid_this_month_ars=rows["paid_this_month_ars"],
    )


def _build_tags_summary(
    ctx: _ReportContext,
    db,
    expenses: list,
    prev_expenses: list,
) -> list[dict]:
    tags = db.query(Tag).filter(Tag.user_id.in_(ctx.uid_list)).all()
    tag_totals: dict[int, float] = {}
    tag_prev_totals: dict[int, float] = {}
    tag_counts: dict[int, int] = {}
    fallback = ctx.fallback

    for expense in expenses:
        for tag in expense.tags or []:
            if tag.group_name == "categoria":
                continue
            tag_totals[tag.id] = tag_totals.get(tag.id, 0) + abs(to_ars(expense, fallback))
            tag_counts[tag.id] = tag_counts.get(tag.id, 0) + 1
    for expense in prev_expenses:
        for tag in expense.tags or []:
            if tag.group_name == "categoria":
                continue
            tag_prev_totals[tag.id] = tag_prev_totals.get(tag.id, 0) + abs(
                to_ars(expense, fallback)
            )

    tags_summary = []
    for tag in sorted(tags, key=lambda t: tag_totals.get(t.id, 0), reverse=True):
        if tag_totals.get(tag.id, 0) > 0:
            tags_summary.append(
                {
                    "name": tag.name,
                    "group": tag.group_name,
                    "color": tag.color,
                    "total": round(tag_totals.get(tag.id, 0), 2),
                    "previous": round(tag_prev_totals.get(tag.id, 0), 2),
                    "count": tag_counts.get(tag.id, 0),
                }
            )
    untagged_total = sum(
        abs(to_ars(expense, fallback))
        for expense in expenses
        if not [tag for tag in (expense.tags or []) if tag.group_name != "categoria"]
        and not expense.is_income
    )
    untagged_prev = sum(
        abs(to_ars(expense, fallback))
        for expense in prev_expenses
        if not [tag for tag in (expense.tags or []) if tag.group_name != "categoria"]
        and not expense.is_income
    )
    untagged_count = sum(
        1
        for expense in expenses
        if not [tag for tag in (expense.tags or []) if tag.group_name != "categoria"]
        and not expense.is_income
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
    return tags_summary


def _build_future_installments_section(ctx: _ReportContext, db) -> dict:
    scheduled = (
        db.query(ScheduledExpense)
        .filter(
            ScheduledExpense.user_id.in_(ctx.uid_list),
            ScheduledExpense.status == "PENDING",
            ScheduledExpense.scheduled_date > ctx.target_end,
        )
        .order_by(ScheduledExpense.scheduled_date)
        .all()
    )
    fallback_rate = (ctx.fallback or {}).get("rate")
    rows = [
        {
            "date": item.scheduled_date,
            "description": item.description,
            "amount": item.amount,
            "currency": item.currency,
        }
        for item in scheduled
    ]
    return build_future_installments(rows, fallback_rate)


def _build_daily_pattern_section(expenses: list, fallback: Any) -> list[dict]:
    day_totals: defaultdict[int, float] = defaultdict(float)
    for expense in expenses:
        if not expense.is_income and expense.date:
            day_totals[expense.date.weekday()] += abs(to_ars(expense, fallback))
    return build_daily_pattern([day_totals[day] for day in range(7)])


def _build_payment_methods(ctx: _ReportContext, db, expenses: list) -> list[dict]:
    cards_map = {
        card.id: card for card in db.query(Card).filter(Card.user_id.in_(ctx.uid_list)).all()
    }
    payment_methods = defaultdict(lambda: {"total": 0.0, "count": 0, "name": ""})
    for expense in expenses:
        if expense.is_income:
            continue
        if expense.card_id and expense.card_id in cards_map:
            card = cards_map[expense.card_id]
            method = f"{card.bank or 'Tarjeta'} {card.card_name}"
        elif expense.account_id:
            method = "Efectivo/Transferencia"
        else:
            method = "Otro"
        payment_methods[method]["total"] = float(payment_methods[method]["total"]) + abs(
            to_ars(expense, ctx.fallback)
        )
        payment_methods[method]["count"] = int(payment_methods[method]["count"]) + 1
        payment_methods[method]["name"] = method
    return sorted(payment_methods.values(), key=lambda x: x["total"], reverse=True)


def _build_investments(ctx: _ReportContext, db) -> list[dict]:
    investments = db.query(Investment).filter(Investment.user_id.in_(ctx.uid_list)).all()
    inv_by_broker = defaultdict(float)
    for investment in investments:
        value = (investment.quantity or 0) * (investment.current_price or investment.avg_cost or 0)
        if value > 0:
            inv_by_broker[investment.broker or "Otro"] += value
    investment_list = [
        {"name": key, "total": round(value, 2)} for key, value in inv_by_broker.items() if value > 0
    ]
    investment_list.sort(key=lambda x: x["total"], reverse=True)
    return investment_list


def _build_velocity(ctx: _ReportContext, previous_total: float, prev_start: date) -> dict:
    days_in_month = monthrange(ctx.y, ctx.m)[1]
    prev_days = monthrange(prev_start.year, prev_start.month)[1]
    return build_velocity_data(
        ctx.total_expenses,
        days_in_month,
        previous_total,
        prev_days,
    )


def _build_weekend(ctx: _ReportContext, expenses: list) -> dict:
    weekend_total = sum(
        abs(to_ars(expense, ctx.fallback))
        for expense in expenses
        if not expense.is_income and expense.date and expense.date.weekday() >= 5
    )
    return build_weekend_data(ctx.total_expenses, weekend_total)


def _build_recurring(expenses: list) -> dict:
    entries = [
        {"description": expense.description, "amount": expense.amount}
        for expense in expenses
        if expense.recurring_expense_id is not None and not expense.is_income
    ]
    return build_recurring_subscription_summary(entries)


def _build_budgets(ctx: _ReportContext, db):
    from app.services.budget_plan import build_overview

    overview = build_overview(db, ctx.user_id, ctx.month_str)
    flat_items = []
    for item in overview.categories:
        flat_items.append(item)
        flat_items.extend(item.children)
    rows = [
        {
            "category_name": item.category_name,
            "has_budget": item.has_budget,
            "budget_amount": item.budget_amount,
            "spent_amount": item.spent_amount,
            "avg_monthly": item.avg_monthly,
        }
        for item in flat_items
    ]
    section = build_budget_section(rows)
    return overview, section


def _build_evidence_context(ctx: _ReportContext, db, budget_items: list[dict]):
    from app.services.report_context import (
        build_budget_vs_real_lines,
        format_compra_mensual_lines,
        get_report_context,
    )

    ref_today = date.today()
    ctx_end = ctx.target_start
    if ctx.target_start.year == ref_today.year and ctx.target_start.month == ref_today.month:
        # Current (partial) month must not count as a window month
        ctx_end = add_months(ctx.target_start, -1)
    report_ctx = get_report_context(ctx.uid_list, db, ctx_end)
    budget_vs_real_lines = build_budget_vs_real_lines(budget_items)
    compra_mensual_lines = format_compra_mensual_lines(report_ctx["compras_mensuales"])
    limited_history = report_ctx["limited"]
    return report_ctx, budget_vs_real_lines, compra_mensual_lines, limited_history


def _build_next_month(
    ctx: _ReportContext,
    all_categories: list[dict],
    tags_summary: list[dict],
    signals: dict,
) -> dict:
    next_start = add_months(ctx.target_start, 1)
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
    suggested = suggested_reserve(signals["compare_3m"])
    return {
        "month": next_start.strftime("%Y-%m"),
        "events": next_events,
        "suggested_reserve": suggested,
        "suggested_reserve_display": format_money(suggested, "ARS") if suggested else None,
    }


def _build_budget_groups(overview) -> list[dict]:
    budget_group_items = []
    if overview.has_plan:
        for group in overview.groups:
            budget_group_items.append(
                {
                    "name": group.display_name,
                    "percentage": group.percentage,
                    "amount": group.amount,
                    "spent": group.spent,
                }
            )
    return budget_group_items


def _build_budget_events(ctx: _ReportContext, db) -> list[dict]:
    from app.services.budget_helpers import get_spending_for_event

    month_start = date(ctx.y, ctx.m, 1)
    month_end = date(ctx.y, ctx.m, 28)  # approximate
    events = (
        db.query(BudgetEvent)
        .filter(
            BudgetEvent.user_id == ctx.user_id,
            BudgetEvent.is_active == True,
            BudgetEvent.start_date <= month_end,
            BudgetEvent.end_date >= month_start,
        )
        .all()
    )
    budget_event_items = []
    for event in events:
        ev_cats = json.loads(event.categories or "[]")
        ev_spent = get_spending_for_event(
            ev_cats, event.start_date, event.end_date, ctx.uid_list, db
        )
        budget_event_items.append(
            {
                "name": event.name,
                "total_amount": event.total_amount,
                "spent": ev_spent,
                "remaining": event.total_amount - ev_spent,
                "start_date": event.start_date.strftime("%d/%m"),
                "end_date": event.end_date.strftime("%d/%m"),
            }
        )
    return budget_event_items


def generate_report_data(user_id: int, month_str: str, db) -> dict:
    """Generate the monthly report data for a user and month."""
    ctx = _load_context(user_id, month_str, db)
    categories = _build_categories(ctx, db)
    trend_history = _build_trend_history(ctx, db)
    expenses, prev_expenses = _load_expenses(ctx, db, categories.prev_start, categories.prev_end)
    top_expenses = _build_top_expenses_section(ctx, expenses)
    accounts_summary = _build_accounts_summary(ctx, db, expenses, prev_expenses)
    cards_summary = _build_cards_summary(ctx, db, expenses, prev_expenses)
    loans = _build_loans_section(ctx, db)
    tags_summary = _build_tags_summary(ctx, db, expenses, prev_expenses)
    future = _build_future_installments_section(ctx, db)
    daily_pattern = _build_daily_pattern_section(expenses, ctx.fallback)
    category_trends = build_category_trends(
        categories.category_values,
        categories.prev_by_cat,
    )
    payment_methods = _build_payment_methods(ctx, db, expenses)
    investments = _build_investments(ctx, db)
    velocity_data = _build_velocity(ctx, categories.previous_total, categories.prev_start)
    recurring = _build_recurring(expenses)
    weekend_data = _build_weekend(ctx, expenses)
    overview, budget_section = _build_budgets(ctx, db)
    budget_items = budget_section["budgets"]
    budget_summary = budget_section["budget_summary"]

    # Deterministic novelty layer: the report compares against the previous
    # three closed months and only surfaces what changed.
    signals = build_signals(
        month_str,
        ctx.uid_list,
        db,
        budget_items=budget_items,
        recurring_expenses=None,
    )
    next_month = _build_next_month(
        ctx,
        categories.all_categories,
        tags_summary,
        signals,
    )

    # Evidence-based report context (budget as context, no questionnaires)
    report_ctx, budget_vs_real_lines, compra_mensual_lines, limited_history = (
        _build_evidence_context(ctx, db, budget_items)
    )

    savings_rate_raw = savings_rate(ctx.total_income, ctx.total_expenses)
    mom_change = percent_change(ctx.total_expenses, categories.previous_total)

    analysis = generate_analysis(
        y=ctx.y,
        m=ctx.m,
        total_expenses=ctx.total_expenses,
        total_income=ctx.total_income,
        savings_rate=savings_rate_raw,
        count=ctx.count,
        mom_change=mom_change,
        last_year_total=categories.last_year_total,
        all_categories=categories.all_categories,
        category_comparison=categories.category_comparison,
        top_expenses_data=top_expenses,
        accounts_summary=accounts_summary,
        cards_summary=cards_summary,
        future_installments=future["upcoming"],
        loans_summary=loans.loans_summary,
        loans_total_debt_ars=loans.total_debt_ars,
        loans_next_payment_ars=loans.next_payment_ars,
        loans_paid_this_month_ars=loans.paid_this_month_ars,
        tags_summary=tags_summary,
        signals=signals,
        next_month=next_month,
        trend_history=trend_history,
        report_ctx=report_ctx,
        budget_vs_real_lines=budget_vs_real_lines,
        compra_mensual_lines=compra_mensual_lines,
        limited_history=limited_history,
    )
    budget_group_items = _build_budget_groups(overview)
    budget_event_items = _build_budget_events(ctx, db)

    loans_summary = loans.loans_summary
    return {
        "version": 2,
        "month": month_str,
        "total_expenses": ctx.total_expenses,
        "total_income": ctx.total_income,
        "savings_rate": round(savings_rate_raw, 1),
        "expense_count": ctx.count,
        "all_categories": categories.all_categories,
        "top_categories": categories.top_categories,
        "category_comparison": categories.category_comparison,
        "previous_total": categories.previous_total,
        "previous_income": categories.previous_income,
        "last_year_total": categories.last_year_total,
        "last_year_income": categories.last_year_income,
        "mom_change": round(mom_change, 1),
        "trend_history": trend_history,
        "top_expenses": top_expenses,
        "accounts_summary": accounts_summary,
        "cards_summary": cards_summary,
        "loans_summary": loans_summary,
        "loans_count": len(loans_summary),
        "loans_total_debt": format_money(loans.total_debt_ars, "ARS"),
        "loans_total_debt_raw": round(loans.total_debt_ars, 2),
        "loans_total_uva": format_uva(loans.total_uva) if loans.total_uva else None,
        "loans_next_payment": format_money(loans.next_payment_ars, "ARS"),
        "loans_next_payment_raw": round(loans.next_payment_ars, 2),
        "loans_paid_this_month": format_money(loans.paid_this_month_ars, "ARS"),
        "loans_paid_this_month_raw": round(loans.paid_this_month_ars, 2),
        "loans_has_data": bool(loans_summary),
        "tags_summary": tags_summary,
        "cuenta_summary": [
            tag for tag in tags_summary if tag.get("group") in ("cuenta", "tarjeta")
        ],
        "future_installments": future["upcoming"],
        "future_by_month": future["by_month"],
        "future_installments_count": future["count"],
        "future_installments_total": future["total"],
        "daily_pattern": daily_pattern,
        "category_trends": category_trends,
        "payment_methods": payment_methods,
        "investments": investments,
        "velocity_data": velocity_data,
        "recurring_expenses": recurring["items"],
        "recurring_expense_count": recurring["count"],
        "recurring_expense_total": recurring["total"],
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
        "credits": loans.credits,
    }
