"""LLM analysis generation for the monthly report.

Keeps prompt/context construction and tolerant JSON parsing out of the report
data assembly and Celery task modules.
"""

from __future__ import annotations

import json
import logging
import re
from datetime import date

from app.domain.money import format_money
from app.services.date_utils import MONTHS_ES

logger = logging.getLogger(__name__)


def _build_llm_context(
    *,
    y: int,
    m: int,
    total_expenses: float,
    total_income: float,
    savings_rate: float,
    count: int,
    mom_change: float,
    last_year_total: float,
    all_categories: list[dict],
    category_comparison: list[dict],
    top_expenses_data: list[dict],
    accounts_summary: list[dict],
    cards_summary: list[dict],
    future_installments: list[dict],
    loans_summary: list[dict],
    loans_total_debt_ars: float,
    loans_next_payment_ars: float,
    loans_paid_this_month_ars: float,
    tags_summary: list[dict],
    signals: dict,
    next_month: dict,
    trend_history: list[dict],
    report_ctx: dict,
    budget_vs_real_lines: list[str],
    compra_mensual_lines: list[str],
) -> str:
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
        f"  - {event['date']}: {event['name']} — {event['note']}" for event in next_month["events"]
    ] or ["  Sin eventos"]

    return f"""RESUMEN MENSUAL - {MONTHS_ES[m]} {y}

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


def _build_prompt(limited_history: bool) -> str:
    from app.services.report_context import monthly_prompt_rules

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

    return prompt + "\n" + monthly_prompt_rules(limited_history)


def _call_llm(llm_context: str, prompt: str) -> str:
    from app.services.llm import LLMMessage, get_client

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
    return raw_text


def _parse_llm_analysis(raw_text: str) -> dict | None:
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
                cleaned = "\n".join(lines[1:-1] if lines[-1].strip() == "```" else lines[1:])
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
                cleaned = "\n".join(lines[1:-1] if lines[-1].strip() == "```" else lines[1:])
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
                cleaned = "\n".join(lines[1:-1] if lines[-1].strip() == "```" else lines[1:])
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
                cleaned = "\n".join(lines[1:-1] if lines[-1].strip() == "```" else lines[1:])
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
    return analysis


def generate_analysis(
    *,
    y: int,
    m: int,
    total_expenses: float,
    total_income: float,
    savings_rate: float,
    count: int,
    mom_change: float,
    last_year_total: float,
    all_categories: list[dict],
    category_comparison: list[dict],
    top_expenses_data: list[dict],
    accounts_summary: list[dict],
    cards_summary: list[dict],
    future_installments: list[dict],
    loans_summary: list[dict],
    loans_total_debt_ars: float,
    loans_next_payment_ars: float,
    loans_paid_this_month_ars: float,
    tags_summary: list[dict],
    signals: dict,
    next_month: dict,
    trend_history: list[dict],
    report_ctx: dict,
    budget_vs_real_lines: list[str],
    compra_mensual_lines: list[str],
    limited_history: bool,
) -> dict:
    from app.services.llm import is_configured

    analysis = None
    if is_configured():
        try:
            llm_context = _build_llm_context(
                y=y,
                m=m,
                total_expenses=total_expenses,
                total_income=total_income,
                savings_rate=savings_rate,
                count=count,
                mom_change=mom_change,
                last_year_total=last_year_total,
                all_categories=all_categories,
                category_comparison=category_comparison,
                top_expenses_data=top_expenses_data,
                accounts_summary=accounts_summary,
                cards_summary=cards_summary,
                future_installments=future_installments,
                loans_summary=loans_summary,
                loans_total_debt_ars=loans_total_debt_ars,
                loans_next_payment_ars=loans_next_payment_ars,
                loans_paid_this_month_ars=loans_paid_this_month_ars,
                tags_summary=tags_summary,
                signals=signals,
                next_month=next_month,
                trend_history=trend_history,
                report_ctx=report_ctx,
                budget_vs_real_lines=budget_vs_real_lines,
                compra_mensual_lines=compra_mensual_lines,
            )
            prompt = _build_prompt(limited_history)
            raw_text = _call_llm(llm_context, prompt)
            analysis = _parse_llm_analysis(raw_text)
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
    return analysis
