"""Render-level regression tests for the monthly report template."""

from app.services.pdf_report import _render_report_html


def _report_with_budgets() -> dict:
    return {
        "month": "2026-11",
        "total_expenses": 1000.0,
        "total_income": 2000.0,
        "savings_rate": 50.0,
        "expense_count": 5,
        "mom_change": 0.0,
        "budgets": [
            {
                "category_name": "Supermercado",
                "budget_amount": 100.0,
                "spent": 85.0,
                "percentage": 85.0,
                "status": "warning",
                "avg_monthly": 40.0,
            }
        ],
        "budget_summary": {
            "total_budget": 100.0,
            "total_spent": 85.0,
            "total_percentage": 85.0,
        },
        "budget_events": [
            {
                "name": "Vacaciones",
                "total_amount": 500.0,
                "spent": 100.0,
                "remaining": 400.0,
                "start_date": "01/11",
                "end_date": "30/11",
            }
        ],
    }


def test_report_html_renders_budget_sections():
    html = _render_report_html(_report_with_budgets(), "Tester")

    assert "Supermercado" in html
    assert 'class="row-warning"' in html
    assert "Vacaciones" in html
