"""Pure functions for building Telegram bot report data.

All functions take (user_id, db) and return plain dicts/dataclasses.
Group-aware: includes accepted family group members' data.
"""

import json
from calendar import monthrange
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Literal
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.models import (
    BudgetEvent,
    Card,
    Category,
    Expense,
    RecurringExpense,
    ScheduledExpense,
)
from app.services.budget_helpers import (
    get_group_user_ids,
)
from app.services.budget_plan import build_overview
from app.services.category_tree import ancestors_of, parent_of

BUE = ZoneInfo("America/Argentina/Buenos_Aires")


# ── Status indicators ────────────────────────────────────────────────
STATUS_EMOJI = {"exceeded": "🔴", "warning": "🟡", "ok": "🟢", "no_budget": "⚪"}


def _status_emoji(status: str) -> str:
    return STATUS_EMOJI.get(status, "⚪")


# ── Data classes ─────────────────────────────────────────────────────


@dataclass
class BudgetCategoryRow:
    name: str
    budget: float
    spent: float
    pct: float
    status: str
    is_child: bool = False


@dataclass
class BudgetGroupRow:
    display_name: str
    amount: float
    spent: float
    pct: float
    status: str


@dataclass
class BudgetStatusReport:
    month: str
    total_budget: float
    total_spent: float
    total_pct: float
    groups: list[BudgetGroupRow]
    flagged: list[BudgetCategoryRow]


@dataclass
class CategorySummary:
    name: str
    emoji: str
    total: float


@dataclass
class ExpenseItem:
    description: str
    amount: float
    currency: str
    date: str
    category: str
    emoji: str


@dataclass
class PeriodSummaryReport:
    label: str
    total: float
    income: float
    net: float
    total_by_currency: dict[str, float]
    income_by_currency: dict[str, float]
    top_categories: list[CategorySummary]
    expenses: list[ExpenseItem]
    count: int


@dataclass
class ScheduledItem:
    description: str
    amount: float
    currency: str
    day: str
    card: str
    is_installment: bool
    installment_label: str


@dataclass
class ScheduledWeek:
    label: str
    items: list[ScheduledItem]
    total: float
    total_by_currency: dict[str, float]


@dataclass
class UpcomingScheduledReport:
    weeks: list[ScheduledWeek]
    total: float
    total_by_currency: dict[str, float]
    count: int


@dataclass
class RecurringItem:
    description: str
    amount: float
    currency: str
    next_date: str
    days_until: int
    frequency: str


@dataclass
class UpcomingRecurringReport:
    items: list[RecurringItem]
    total: float
    total_by_currency: dict[str, float]
    count: int


# ── Week range helpers ───────────────────────────────────────────────


def _current_week_range() -> tuple[date, date]:
    today = datetime.now(BUE).date()
    start = today - timedelta(days=today.weekday() + 7)
    end = start + timedelta(days=6)
    return start, end


def _current_month_range() -> tuple[date, date]:
    today = datetime.now(BUE).date()
    start = date(today.year, today.month, 1)
    end = date(today.year, today.month, monthrange(today.year, today.month)[1])
    return start, end


# ── Category emoji (matches telegram_bot.py) ────────────────────────

_CAT_EMOJI: dict[str, str] = {
    "salud": "🏥",
    "alimentación": "🍽️",
    "alimentos": "🍽️",
    "supermercado": "🛒",
    "transporte": "🚗",
    "servicios": "⚡",
    "entretenimiento": "🎬",
    "educación": "📚",
    "ropa": "👕",
    "indumentaria": "👕",
    "viajes": "✈️",
    "hogar": "🏠",
    "tecnología": "💻",
    "mascotas": "🐾",
    "deporte": "🏋️",
    "inversiones": "📈",
    "impuestos": "🧾",
    "seguros": "🛡️",
    "banco": "🏦",
    "suscripciones": "📲",
    "farmacia": "💊",
    "médico": "🩺",
    "médicos": "🩺",
    "taxi": "🚕",
    "uber": "🚕",
    "combustible": "⛽",
    "nafta": "⛽",
    "restaurante": "🍴",
    "café": "☕",
    "cafetería": "☕",
    "bar": "🍺",
    "fast food": "🍔",
    "netflix": "📺",
    "spotify": "🎵",
    "streaming": "📺",
    "gimnasio": "🏋️",
    "librería": "📖",
    "colegio": "🏫",
    "universidad": "🎓",
    "luz": "💡",
    "gas": "🔥",
    "agua": "💧",
    "internet": "🌐",
    "celular": "📱",
    "supermercados": "🛒",
    "almacén": "🛒",
    "verdulería": "🥦",
}


def _cat_emoji(name: str) -> str:
    key = name.lower().strip()
    if key in _CAT_EMOJI:
        return _CAT_EMOJI[key]
    # Custom roots such as "Café y snacks" should still get the café emoji.
    for token, emoji in _CAT_EMOJI.items():
        if token in key:
            return emoji
    return "📂"


def build_cat_levels(category_id: int | None, db: Session) -> list[str]:
    """Build category hierarchy list from category_id.

    Only same-owner ancestors count (issue #481) and the walk is cycle-safe.
    """
    if not category_id:
        return []
    cat = db.query(Category).filter(Category.id == category_id).first()
    if not cat:
        return []
    levels = [cat.name]
    levels.extend(anc.name for anc in reversed(ancestors_of(cat, db)))
    return list(reversed(levels))


# ── 1. Budget status report ──────────────────────────────────────────


def _flatten_summary_items(items):
    flattened = []
    for item in items:
        flattened.append((item, False))
        for child in item.children:
            flattened.append((child, True))
    return flattened


def build_budget_status(user_id: int, db: Session) -> BudgetStatusReport:
    """Build budget vs spending status for the current month, group-aware."""
    today = datetime.now(BUE).date()
    month_label = f"{today.year}-{today.month:02d}"
    overview = build_overview(db, user_id, month_label)
    if not overview.has_plan:
        return BudgetStatusReport(
            month=month_label,
            total_budget=0,
            total_spent=0,
            total_pct=0,
            groups=[],
            flagged=[],
        )

    flagged: list[BudgetCategoryRow] = []
    for item, is_child in _flatten_summary_items(overview.categories):
        if not item.has_budget or item.status not in ("warning", "exceeded"):
            continue
        flagged.append(
            BudgetCategoryRow(
                name=item.category_name,
                budget=round(float(item.budget_amount), 2),
                spent=round(float(item.spent_amount), 2),
                pct=round(float(item.percentage) * 100, 1),
                status=item.status,
                is_child=is_child,
            )
        )
    flagged.sort(key=lambda x: x.pct, reverse=True)

    group_rows: list[BudgetGroupRow] = []
    for group in overview.groups:
        pct = round((group.spent / group.amount * 100) if group.amount > 0 else 0, 1)
        status = "exceeded" if pct >= 100 else "warning" if pct >= 80 else "ok"
        group_rows.append(
            BudgetGroupRow(
                display_name=group.display_name,
                amount=round(float(group.amount), 2),
                spent=round(float(group.spent), 2),
                pct=pct,
                status=status,
            )
        )

    total_budget = round(sum(group.amount for group in overview.groups), 2)
    total_spent = round(sum(group.spent for group in overview.groups), 2)
    total_pct = round((total_spent / total_budget * 100) if total_budget > 0 else 0, 1)

    return BudgetStatusReport(
        month=month_label,
        total_budget=total_budget,
        total_spent=total_spent,
        total_pct=total_pct,
        groups=group_rows,
        flagged=flagged,
    )


# ── 2. Period summary (week | month) ────────────────────────────────


def _get_category_name(cat_id: int | None, db: Session) -> str:
    if not cat_id:
        return "Sin categoría"
    cat = db.query(Category).filter(Category.id == cat_id).first()
    if not cat:
        return "Sin categoría"
    parent = parent_of(cat, db)  # same-owner only (issue #481)
    if parent:
        return f"{parent.name} > {cat.name}"
    return cat.name


def build_period_summary(
    user_id: int,
    uid_list: list[int],
    period: Literal["week", "month"],
    db: Session,
) -> PeriodSummaryReport:
    """Build expense+income summary for a period.

    Week: totals + last 10 expenses (chronological, most recent first).
    Month: totals + top 10 expenses (by amount).
    """
    if period == "week":
        start, end = _current_week_range()
        label_start = start.strftime("%d/%m")
        label_end = end.strftime("%d/%m")
        label = f"Semana {label_start} – {label_end}"
    else:
        start, end = _current_month_range()
        label = start.strftime("%B %Y").capitalize()

    expenses = (
        db.query(Expense)
        .filter(Expense.user_id.in_(uid_list), Expense.date >= start, Expense.date <= end)
        .all()
    )

    # Totals (mixed — same as platform)
    total = sum(abs(e.amount) for e in expenses if not e.is_income)
    income = sum(abs(e.amount) for e in expenses if e.is_income)
    count = sum(1 for e in expenses if not e.is_income)

    # Per-currency totals
    total_by_currency: dict[str, float] = defaultdict(float)
    income_by_currency: dict[str, float] = defaultdict(float)
    for e in expenses:
        cur = e.currency or "ARS"
        if e.is_income:
            income_by_currency[cur] += abs(e.amount)
        else:
            total_by_currency[cur] += abs(e.amount)

    # Top 5 categories by spending (mixed currency)
    by_cat: dict[int, dict] = defaultdict(lambda: {"total": 0.0, "name": ""})
    for e in expenses:
        if e.is_income:
            continue
        key = e.category_id or 0
        by_cat[key]["total"] += abs(e.amount)
        if not by_cat[key]["name"]:
            by_cat[key]["name"] = _get_category_name(e.category_id, db)

    top_cats = sorted(by_cat.values(), key=lambda x: x["total"], reverse=True)[:5]
    top_categories = [
        CategorySummary(
            name=c["name"],
            emoji=_cat_emoji(c["name"].split(" > ")[0] if " > " in c["name"] else c["name"]),
            total=round(c["total"], 2),
        )
        for c in top_cats
    ]

    # Expense list: week → last 10 chronological; month → top 10 by amount
    non_income = [e for e in expenses if not e.is_income]
    if period == "week":
        sorted_expenses = sorted(non_income, key=lambda e: (e.date, -abs(e.amount)))[:10]
    else:
        sorted_expenses = sorted(non_income, key=lambda e: abs(e.amount), reverse=True)[:10]

    expense_items = [
        ExpenseItem(
            description=(e.description or "")[:35],
            amount=abs(e.amount),
            currency=e.currency or "ARS",
            date=e.date.strftime("%d/%m"),
            category=_get_category_name(e.category_id, db),
            emoji=_cat_emoji(
                _get_category_name(e.category_id, db).split(" > ")[0]
                if " > " in _get_category_name(e.category_id, db)
                else _get_category_name(e.category_id, db)
            ),
        )
        for e in sorted_expenses
    ]

    return PeriodSummaryReport(
        label=label,
        total=round(total, 2),
        income=round(income, 2),
        net=round(total - income, 2),
        total_by_currency=dict(total_by_currency),
        income_by_currency=dict(income_by_currency),
        top_categories=top_categories,
        expenses=expense_items,
        count=count,
    )


# ── 3. Upcoming scheduled expenses ──────────────────────────────────


def build_upcoming_scheduled(
    uid_list: list[int], days: int, db: Session
) -> UpcomingScheduledReport:
    """Build upcoming PENDING scheduled expenses grouped by week."""
    today = datetime.now(BUE).date()
    end = today + timedelta(days=days)

    items = (
        db.query(ScheduledExpense)
        .filter(
            ScheduledExpense.user_id.in_(uid_list),
            ScheduledExpense.status == "PENDING",
            ScheduledExpense.scheduled_date >= today,
            ScheduledExpense.scheduled_date <= end,
        )
        .order_by(ScheduledExpense.scheduled_date)
        .all()
    )

    # Load card names
    card_ids = {s.card_id for s in items if s.card_id}
    cards = db.query(Card).filter(Card.id.in_(card_ids)).all() if card_ids else []
    card_map = {c.id: c for c in cards}

    # Group by ISO week
    weeks_map: dict[str, list[ScheduledItem]] = defaultdict(list)
    for s in items:
        week_key = s.scheduled_date.isocalendar()[1]
        card_obj = card_map.get(s.card_id)
        card_name = ""
        if card_obj:
            # Decrypt if needed — card_name is EncryptedType
            card_name = getattr(card_obj.card_name, "decrypt", lambda: card_obj.card_name)()
            if callable(card_name):
                card_name = str(card_name)

        is_inst = s.installment_total > 1
        label = f"{s.installment_number}/{s.installment_total}" if is_inst else ""

        day_label = s.scheduled_date.strftime("%d/%m")
        day_name = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"][s.scheduled_date.weekday()]

        weeks_map[f"{week_key}"].append(
            ScheduledItem(
                description=(s.description or "")[:40],
                amount=abs(s.amount),
                currency=s.currency or "ARS",
                day=f"{day_name} {day_label}",
                card=card_name,
                is_installment=is_inst,
                installment_label=label,
            )
        )

    total_all = 0.0
    total_by_currency: dict[str, float] = defaultdict(float)
    week_rows: list[ScheduledWeek] = []
    for week_key in sorted(weeks_map.keys()):
        week_items = weeks_map[week_key]
        week_by_currency: dict[str, float] = defaultdict(float)
        for item in week_items:
            week_by_currency[item.currency] += item.amount
            total_by_currency[item.currency] += item.amount
        week_total = sum(i.amount for i in week_items)
        total_all += week_total

        # Find the first date in this week for a label
        first_date = items[0].scheduled_date  # placeholder
        for s in items:
            if str(s.scheduled_date.isocalendar()[1]) == week_key:
                first_date = s.scheduled_date
                break

        week_label = f"Semana del {first_date.strftime('%d/%m')}"
        week_rows.append(
            ScheduledWeek(
                label=week_label,
                items=week_items,
                total=round(week_total, 2),
                total_by_currency=dict(week_by_currency),
            )
        )

    return UpcomingScheduledReport(
        weeks=week_rows,
        total=round(total_all, 2),
        total_by_currency=dict(total_by_currency),
        count=len(items),
    )


# ── 4. Upcoming recurring expenses ──────────────────────────────────


def build_upcoming_recurring(
    uid_list: list[int], days: int, db: Session
) -> UpcomingRecurringReport:
    """Build active recurring expenses due within the next N days."""
    today = datetime.now(BUE).date()
    end = today + timedelta(days=days)

    items = (
        db.query(RecurringExpense)
        .filter(
            RecurringExpense.user_id.in_(uid_list),
            RecurringExpense.is_active == True,
            RecurringExpense.next_charge_date.isnot(None),
            RecurringExpense.next_charge_date >= today,
            RecurringExpense.next_charge_date <= end,
        )
        .order_by(RecurringExpense.next_charge_date)
        .all()
    )

    total = 0.0
    total_by_currency: dict[str, float] = defaultdict(float)
    recurring_items: list[RecurringItem] = []
    for r in items:
        days_until = (r.next_charge_date - today).days
        currency = r.currency or "ARS"
        total += abs(r.amount)
        total_by_currency[currency] += abs(r.amount)
        recurring_items.append(
            RecurringItem(
                description=(r.description or "")[:40],
                amount=abs(r.amount),
                currency=currency,
                next_date=r.next_charge_date.strftime("%d/%m"),
                days_until=days_until,
                frequency=r.frequency or "monthly",
            )
        )

    return UpcomingRecurringReport(
        items=recurring_items,
        total=round(total, 2),
        total_by_currency=dict(total_by_currency),
        count=len(items),
    )


# ── Refactored: weekly report data builder ──────────────────────────


def build_weekly_report_data(user_id: int, start: date, end: date, db) -> dict:
    """Build complete weekly report data for a user.

    Extracted from tasks/weekly_summary.py to be reusable.
    """
    uid_list = get_group_user_ids(user_id, db)

    # 1. Weekly expenses
    expenses = (
        db.query(Expense)
        .filter(Expense.user_id.in_(uid_list), Expense.date >= start, Expense.date <= end)
        .all()
    )
    total_expenses = sum(abs(e.amount) for e in expenses if not e.is_income)
    transaction_count = sum(1 for e in expenses if not e.is_income)

    # Per-currency totals for weekly
    weekly_by_currency: dict[str, float] = defaultdict(float)
    for e in expenses:
        if not e.is_income:
            weekly_by_currency[e.currency or "ARS"] += abs(e.amount)

    # 2. Monthly accumulated
    today = date.today()
    month_start = date(today.year, today.month, 1)
    monthly_expenses = (
        db.query(Expense)
        .filter(Expense.user_id.in_(uid_list), Expense.date >= month_start, Expense.date <= today)
        .all()
    )
    monthly_accumulated = sum(abs(e.amount) for e in monthly_expenses if not e.is_income)

    # Per-currency totals for monthly
    monthly_by_currency: dict[str, float] = defaultdict(float)
    for e in monthly_expenses:
        if not e.is_income:
            monthly_by_currency[e.currency or "ARS"] += abs(e.amount)

    # 3. Category breakdown (top 5)
    by_cat: dict[int, dict] = defaultdict(lambda: {"total": 0.0, "name": ""})
    for e in expenses:
        if e.is_income:
            continue
        key = e.category_id or 0
        by_cat[key]["total"] += abs(e.amount)
        if not by_cat[key]["name"]:
            by_cat[key]["name"] = _get_category_name(e.category_id, db)
    categories = sorted(by_cat.values(), key=lambda x: x["total"], reverse=True)[:5]

    # 4. Top 10 expenses
    top_expenses = sorted(
        [e for e in expenses if not e.is_income], key=lambda e: abs(e.amount), reverse=True
    )[:10]
    top_expenses_data = [
        {
            "date": e.date.strftime("%d/%m"),
            "description": (e.description or "")[:25],
            "amount": abs(e.amount),
            "currency": e.currency or "ARS",
            "category": _get_category_name(e.category_id, db)[:12],
        }
        for e in top_expenses
    ]

    # 5. Upcoming expenses (next week)
    next_start, next_end = _next_week_range()
    upcoming = (
        db.query(ScheduledExpense)
        .filter(
            ScheduledExpense.user_id.in_(uid_list),
            ScheduledExpense.status == "PENDING",
            ScheduledExpense.scheduled_date >= next_start,
            ScheduledExpense.scheduled_date <= next_end,
        )
        .order_by(ScheduledExpense.scheduled_date)
        .all()
    )
    upcoming_expenses = [
        {
            "date": exp.scheduled_date.strftime("%d/%m"),
            "description": (exp.description or "")[:30],
            "amount": abs(exp.amount),
            "currency": exp.currency or "ARS",
            "category": _get_category_name(exp.category_id, db),
        }
        for exp in upcoming
    ]

    # 6. Budget warnings (≥80%) from the current month snapshot
    from app.services.budget_helpers import get_spending_for_event

    today_bue = datetime.now(BUE).date()
    overview = build_overview(db, user_id, f"{today_bue.year}-{today_bue.month:02d}")
    flat_summary = _flatten_summary_items(overview.categories)
    budget_items = []
    for item, _is_child in flat_summary:
        if not item.has_budget:
            continue
        pct = round(float(item.percentage) * 100, 1)
        if pct >= 80:
            status = "exceeded" if pct >= 100 else "warning"
            budget_items.append(
                {
                    "category_name": item.category_name,
                    "budget_amount": item.budget_amount,
                    "spent": item.spent_amount,
                    "percentage": pct,
                    "status": status,
                }
            )

    # 7. Active budget events
    events = (
        db.query(BudgetEvent)
        .filter(
            BudgetEvent.user_id == user_id,
            BudgetEvent.is_active == True,
            BudgetEvent.end_date >= today_bue,
        )
        .all()
    )
    event_items = []
    for ev in events:
        cats = json.loads(ev.categories or "[]")
        ev_spent = get_spending_for_event(cats, ev.start_date, ev.end_date, uid_list, db)
        event_items.append(
            {
                "name": ev.name,
                "total_amount": ev.total_amount,
                "spent": ev_spent,
                "remaining": ev.total_amount - ev_spent,
                "end_date": ev.end_date.strftime("%d/%m"),
            }
        )

    # 8. Upcoming recurring (next 7 days)
    upcoming_recurring = (
        db.query(RecurringExpense)
        .filter(
            RecurringExpense.user_id == user_id,
            RecurringExpense.is_active == True,
            RecurringExpense.next_charge_date.isnot(None),
            RecurringExpense.next_charge_date >= today_bue,
            RecurringExpense.next_charge_date <= today_bue + timedelta(days=7),
        )
        .order_by(RecurringExpense.next_charge_date)
        .all()
    )
    recurring_items = [
        {
            "description": rec.description[:30],
            "amount": rec.amount,
            "currency": rec.currency or "ARS",
            "next_date": rec.next_charge_date.strftime("%d/%m"),
            "days_until": (rec.next_charge_date - today_bue).days,
        }
        for rec in upcoming_recurring
    ]

    # 9. Tag breakdown
    tag_breakdown: dict[tuple[str, str], dict] = {}
    for e in expenses:
        if e.is_income:
            continue
        for t in e.tags or []:
            if t.group_name == "categoria":
                continue
            key = (t.group_name, t.name)
            if key not in tag_breakdown:
                tag_breakdown[key] = {
                    "name": t.name,
                    "group": t.group_name,
                    "color": t.color,
                    "total": 0.0,
                    "count": 0,
                }
            tag_breakdown[key]["total"] += abs(e.amount)
            tag_breakdown[key]["count"] += 1
    untagged = sum(
        abs(e.amount)
        for e in expenses
        if not [t for t in (e.tags or []) if t.group_name != "categoria"] and not e.is_income
    )
    if untagged > 0:
        tag_breakdown[("", "Sin tag")] = {
            "name": "Sin tag",
            "group": None,
            "color": "#94a3b8",
            "total": untagged,
            "count": sum(
                1
                for e in expenses
                if not [t for t in (e.tags or []) if t.group_name != "categoria"]
                and not e.is_income
            ),
        }
    tag_list = sorted(tag_breakdown.values(), key=lambda x: x["total"], reverse=True)

    # 10. Evidence-based context (budget as context, no questionnaires)
    from app.services.date_utils import add_months
    from app.services.report_context import build_budget_vs_real_lines, get_report_context

    month_anchor = date(today_bue.year, today_bue.month, 1)
    weekly_ctx = get_report_context(uid_list, db, add_months(month_anchor, -1))
    budget_vs_real = build_budget_vs_real_lines(
        [
            {
                "category_name": item.category_name,
                "budget_amount": item.budget_amount,
                "spent": item.spent_amount,
                "avg_monthly": item.avg_monthly,
            }
            for item, _is_child in flat_summary
            if item.has_budget
        ]
    )

    return {
        "week_start": start.strftime("%d/%m"),
        "week_end": end.strftime("%d/%m/%Y"),
        "total_expenses": total_expenses,
        "total_by_currency": dict(weekly_by_currency),
        "monthly_accumulated": monthly_accumulated,
        "monthly_by_currency": dict(monthly_by_currency),
        "transaction_count": transaction_count,
        "categories": categories,
        "upcoming_expenses": upcoming_expenses,
        "top_expenses": top_expenses_data,
        "budgets": sorted(budget_items, key=lambda x: x["percentage"], reverse=True),
        "budget_events": event_items,
        "upcoming_recurring": recurring_items,
        "upcoming_combined_count": len(upcoming_expenses) + len(recurring_items),
        "upcoming_combined_total": sum(e.get("amount", 0) for e in upcoming_expenses)
        + sum(r.get("amount", 0) for r in recurring_items),
        "tag_breakdown": tag_list,
        "budget_vs_real": budget_vs_real,
        "compra_mensual": weekly_ctx["compras_mensuales"],
        "history_months": weekly_ctx["history_months"],
        "limited_history": weekly_ctx["limited"],
    }


def _next_week_range() -> tuple[date, date]:
    """Get the upcoming week range (Monday–Sunday)."""
    today = datetime.now(BUE).date()
    days_until_next_monday = (7 - today.weekday()) % 7
    if days_until_next_monday == 0:
        days_until_next_monday = 7
    start = today + timedelta(days=days_until_next_monday)
    end = start + timedelta(days=6)
    return start, end
