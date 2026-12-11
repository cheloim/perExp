"""HTTP tests for the inline report detail and the autonomous HTML export."""

import json
from datetime import datetime

from fastapi.testclient import TestClient

from app.database import get_db
from app.models import MonthlyReport
from app.services.auth import get_current_user
from main import app


def _client(db, user) -> TestClient:
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: user
    return TestClient(app)


def _report_data(**overrides) -> dict:
    data = {
        "version": 2,
        "month": "2026-11",
        "total_expenses": 1_284_500.0,
        "total_income": 1_950_000.0,
        "savings_rate": 34.1,
        "expense_count": 42,
        "mom_change": -8.4,
        "previous_total": 1_402_000.0,
        "trend_history": [
            {"month": "2026-06", "expenses": 1_180_000, "income": 1_900_000},
            {"month": "2026-11", "expenses": 1_284_500, "income": 1_950_000},
        ],
        "all_categories": [
            {"name": "Supermercado", "total": 342_800, "count": 8, "color": "#1c71d8"},
            {"name": "Ocio", "total": 142_900, "count": 5, "color": "#e01b24"},
        ],
        "analysis": {
            "resume": "Noviembre cerró 8,4% abajo de octubre.",
            "highlights": ["Transporte bajó", "Ahorro subió"],
            "concern": "Ocio pasó el presupuesto.",
            "tip": "Reservá la cuota del notebook.",
        },
        "novelty": {
            "kind": "budget_cross_100",
            "message": "Ocio pasó el presupuesto por primera vez en 3 meses.",
        },
        "signals": [{"kind": "sustained_up", "message": "Supermercado lleva 3 meses arriba."}],
        "compare_3m": [
            {
                "name": "Supermercado",
                "current": 342_800,
                "average": 318_000,
                "delta": 24_800,
            }
        ],
        "future_by_month": [{"month": "2026-12", "total": 412_300, "count": 23}],
        "future_installments": [
            {"date": "10/12/2026", "description": "Notebook", "amount": 118_000}
        ],
        "future_installments_count": 23,
        "future_installments_total": 386_400,
        "budgets": [
            {
                "category_name": "Ocio",
                "budget_amount": 120_000,
                "spent": 142_900,
                "percentage": 119.1,
            }
        ],
        "budget_summary": {
            "total_budget": 1_590_000,
            "total_spent": 1_284_000,
            "total_percentage": 81,
        },
        "next_month": {
            "month": "2026-12",
            "events": [
                {
                    "date": "2026-12-08",
                    "name": "Día de la Inmaculada",
                    "note": "Feriado",
                    "suggested_category": None,
                    "weight": 1,
                }
            ],
            "suggested_reserve": 150_000,
            "suggested_reserve_display": "$ 150.000,00",
        },
        "credits": {"active_count": 0, "loans": [], "prepayments": []},
    }
    data.update(overrides)
    return data


def _row(db, user, data: dict) -> MonthlyReport:
    report = MonthlyReport(
        user_id=user.id,
        month=data["month"],
        status="READY",
        report_data=json.dumps(data),
        generated_at=datetime(2026, 12, 10, 12, 0, 0),
    )
    db.add(report)
    db.commit()
    return report


def test_report_detail_returns_the_stored_payload(db, test_user):
    _row(db, test_user, _report_data())
    response = _client(db, test_user).get("/dashboard/monthly-reports/2026-11")

    assert response.status_code == 200
    assert response.json()["month"] == "2026-11"
    assert response.json()["version"] == 2
    assert response.json()["generated_at"]


def test_missing_or_unready_report_is_rejected(db, test_user):
    client = _client(db, test_user)

    assert client.get("/dashboard/monthly-reports/2025-01").status_code == 404

    report = MonthlyReport(
        user_id=test_user.id,
        month="2026-10",
        status="PENDING",
        report_data="{}",
    )
    db.add(report)
    db.commit()
    assert client.get("/dashboard/monthly-reports/2026-10").status_code == 409


def test_html_export_is_an_attachment_and_has_no_credits_page(db, test_user):
    _row(db, test_user, _report_data())
    response = _client(db, test_user).get("/dashboard/monthly-reports/2026-11/export")

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/html")
    assert 'filename="reporte-2026-11.html"' in response.headers["content-disposition"]
    html = response.text
    assert "Oikonomia" in html
    assert "La lectura del mes" in html
    assert "Qué cambió vs 3 meses" in html
    assert "Próximo mes" in html
    assert "Página 2 de 2" not in html


def test_html_export_splits_a_long_reading_into_paragraphs(db, test_user):
    resume = (
        "En noviembre gastaste $2.783.300,72 en 71 transacciones, un 11,6% menos que octubre. "
        "El gasto total bajó $366.919,57 frente a octubre. "
        "No se registraron ingresos, por lo que la tasa de ahorro fue 0%. "
        "Entre las subcategorías con al menos 3 transacciones, destacaron Suscripciones y Delivery. "
        "No hay saldos de cuentas informados; los medios de pago detallados suman $598.276,89. "
        "Hay $1.763.592,47 en 20 cuotas futuras y una cuota hipotecaria de $849.686,10. "
        "En la serie disponible, el gasto bajó desde el pico de agosto durante septiembre, octubre y noviembre. "
        "Delivery subió 169,5% frente a octubre y Restaurantes bajó 39,8%."
    )
    _row(
        db,
        test_user,
        _report_data(
            analysis={
                "resume": resume,
                "highlights": ["Delivery subió", "Restaurantes bajó"],
                "concern": "No hubo ingresos este mes.",
                "tip": "Reservá la cuota hipotecaria antes de fin de mes.",
                "next_month_suggestion": "Limitá Delivery a $150.000.",
            }
        ),
    )

    html = _client(db, test_user).get("/dashboard/monthly-reports/2026-11/export").text

    assert html.count('class="reading-paragraph"') >= 3
    assert "Restaurantes bajó 39,8%." in html
    assert 'class="reading-notes"' in html
    assert 'class="reading-note is-tip"' in html


def test_html_export_omits_the_three_month_card_when_it_has_no_content(db, test_user):
    _row(db, test_user, _report_data(signals=[], compare_3m=[], novelty={}))

    html = _client(db, test_user).get("/dashboard/monthly-reports/2026-11/export").text

    assert "Qué cambió vs 3 meses" not in html


def test_html_export_adds_the_credits_page_when_needed(db, test_user):
    data = _report_data(
        credits={
            "active_count": 1,
            "total_debt": 3_700_000,
            "total_debt_display": "$ 3.700.000,00",
            "pending_installments": 16,
            "next_payment_display": "$ 309.800,00",
            "next_due_date": "2026-01-05",
            "loans": [
                {
                    "type": "Hipotecario",
                    "entity": "Banco Nación",
                    "unit": "ARS",
                    "balance": "$ 3.700.000,00",
                    "payment": "$ 309.800,00",
                    "next_due_date": "05/01/2027",
                    "term_total": 24,
                    "paid_installments": 6,
                    "remaining_installments": 16,
                    "annulled_installments": 2,
                }
            ],
            "prepayments": [
                {
                    "entity": "Banco Nación",
                    "unit": "ARS",
                    "date": "03/12/2026",
                    "amount": "$ 500.000,00",
                    "fee": "$ 0,00",
                    "strategy": "reduce_term",
                    "impact": {
                        "next_interest_before": 133_000,
                        "next_interest_after": 117_200,
                        "interest_saved_next_period": 15_800,
                        "payment_before": 309_800,
                        "payment_after": 309_800,
                        "balance_before": 4_200_000,
                        "balance_after": 3_700_000,
                        "remaining_installments_before": 18,
                        "remaining_installments_after": 16,
                        "total_interest_saved": 352_000,
                    },
                }
            ],
        }
    )
    _row(db, test_user, data)
    response = _client(db, test_user).get("/dashboard/monthly-reports/2026-11/export")

    assert response.status_code == 200
    assert "Créditos" in response.text
    assert "Página 2 de 2" in response.text
    assert "Impacto del último adelanto" in response.text
    assert "Reducir plazo" in response.text


def test_export_escapes_user_and_llm_text(db, test_user):
    data = _report_data(
        analysis={
            "resume": "<script>alert(1)</script>",
            "highlights": [],
            "concern": None,
            "tip": "",
        }
    )
    data["all_categories"][0]["name"] = "<img src=x onerror=alert(1)>"
    _row(db, test_user, data)
    html = _client(db, test_user).get("/dashboard/monthly-reports/2026-11/export").text

    assert "<script>alert(1)</script>" not in html
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in html
    assert "<img src=x" not in html
