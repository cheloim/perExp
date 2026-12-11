"""Self-contained HTML export for the monthly report.

No external CDN, fonts, JS frameworks or API calls. The file is a snapshot:
light/dark theme, CSS hover tips and print CSS for saving a PDF.
"""

from __future__ import annotations

import re
from html import escape

from app.services.date_utils import MONTHS_ES
from app.services.money import format_money


def _e(value: object) -> str:
    return escape(str(value if value is not None else ""))


def _month_label(month: str) -> str:
    try:
        year, month_number = month.split("-")
        return f"{MONTHS_ES.get(int(month_number), month_number)} {year}"
    except (ValueError, AttributeError):
        return month


def _fmt(value: object, currency: str = "ARS") -> str:
    try:
        return format_money(float(value or 0), currency)
    except (TypeError, ValueError):
        return "—"


def _fmt_unit(value: object, unit: str) -> str:
    if unit == "UVA":
        try:
            return (
                f"{float(value or 0):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
                + " UVA"
            )
        except (TypeError, ValueError):
            return "—"
    return _fmt(value)


def _tip(text: object) -> str:
    return f'<span class="tip" tabindex="0" data-tip="{_e(text)}">i</span>'


def _bar(value: float, maximum: float, color: str = "var(--accent)") -> str:
    width = max(0.0, min(100.0, (value / maximum * 100) if maximum > 0 else 0))
    return (
        '<span class="bar"><span class="bar-fill" '
        f'style="width:{width:.1f}%;background:{color}"></span></span>'
    )


def _summary(data: dict) -> str:
    total = data.get("total_expenses") or 0
    income = data.get("total_income") or 0
    savings = data.get("savings_rate") or 0
    budget_pct = (data.get("budget_summary") or {}).get("total_percentage") or 0
    future_total = data.get("future_installments_total") or 0
    return f"""
    <section class="summary">
      <div><span>Gastaste</span><strong>{_e(_fmt(total))}</strong><small>{_e(data.get("mom_change", 0))}% vs mes anterior {_tip(f"Mes anterior: {_fmt(data.get('previous_total', 0))}")}</small></div>
      <div><span>Ahorraste</span><strong>{_e(_fmt((income or 0) - (total or 0)))}</strong><small>{_e(savings)}% de los ingresos {_tip(f"Ingresos: {_fmt(income)}")}</small></div>
      <div><span>Presupuesto</span><strong>{_e(budget_pct)}%</strong><small>{_e(_fmt((data.get("budget_summary") or {}).get("total_spent", 0)))} usado {_tip(f"Límite: {_fmt((data.get('budget_summary') or {}).get('total_budget', 0))}")}</small></div>
      <div><span>Próximos 30 días</span><strong>{_e(_fmt(future_total))}</strong><small>{_e(data.get("future_installments_count", 0))} compromisos {_tip("Cuotas y suscripciones pendientes")}</small></div>
    </section>"""


def _reading_paragraphs(text: object, max_chars: int = 320) -> list[str]:
    """Split a generated reading into short, readable paragraphs.

    The LLM often returns one dense paragraph with several sentences. The HTML
    export has no markdown renderer, so this keeps the complete text but groups
    sentences into paragraphs that fit comfortably in print.
    """
    normalized = " ".join(str(text or "").split())
    if not normalized:
        return []
    sentences = re.split(r"(?<=[.!?])\s+", normalized)
    paragraphs: list[str] = []
    current = ""
    for sentence in sentences:
        sentence = sentence.strip()
        if not sentence:
            continue
        if current and len(current) + len(sentence) + 1 > max_chars:
            paragraphs.append(current)
            current = sentence
        else:
            current = f"{current} {sentence}".strip()
    if current:
        paragraphs.append(current)
    return paragraphs


def _analysis_block(data: dict) -> str:
    analysis = data.get("analysis") or {}
    resume = analysis.get("resume") or analysis.get("summary") or ""
    highlights = analysis.get("highlights") or []
    concern = analysis.get("concern")
    tip = analysis.get("tip")
    next_month = analysis.get("next_month_suggestion")
    paragraphs = _reading_paragraphs(resume)
    reading = (
        "".join(f'<p class="reading-paragraph">{_e(item)}</p>' for item in paragraphs)
        or '<p class="muted">Sin análisis narrativo disponible.</p>'
    )
    bullets = "".join(f"<li>{_e(item)}</li>" for item in highlights[:3])
    notes = []
    if concern:
        notes.append(("Ojo", concern, "is-warn"))
    if tip:
        notes.append(("Consejo", tip, "is-tip"))
    if next_month:
        notes.append(("Próximo mes", next_month, "is-next"))
    notes_html = "".join(
        f'<div class="reading-note {kind}"><span>{label}</span><p>{_e(value)}</p></div>'
        for label, value, kind in notes
    )
    return f"""
    <section class="card analysis-card">
      <div class="card-head"><h2>La lectura del mes</h2><span class="muted">Qué pasó y qué mirar</span></div>
      <div class="reading">
        {reading}
        {f'<ul class="clean reading-points">{bullets}</ul>' if bullets else ""}
      </div>
      {f'<div class="reading-notes">{notes_html}</div>' if notes_html else ""}
    </section>"""


def _signals_block(data: dict) -> str:
    signals = data.get("signals") or []
    compare = data.get("compare_3m") or []
    signal_rows = "".join(
        f'<li><span class="signal-dot"></span>{_e(signal.get("message", ""))}</li>'
        for signal in signals[:3]
    )
    compare_rows = "".join(
        f"""
        <tr>
          <td>{_e(item.get("name"))}</td>
          <td class="num">{_e(_fmt(item.get("current")))}</td>
          <td class="num">{_e(_fmt(item.get("average")))}</td>
          <td class="num {"good" if (item.get("delta") or 0) <= 0 else "bad"}">{_e(_fmt(item.get("delta")))}</td>
        </tr>"""
        for item in compare[:6]
    )
    if not signal_rows and not compare_rows:
        return ""
    signals_html = f'<ul class="signals">{signal_rows}</ul>' if signal_rows else ""
    compare_html = (
        f"""
      <table class="table compact">
        <thead><tr><th>Categoría</th><th class="num">Este mes</th><th class="num">Promedio 3m</th><th class="num">Diferencia</th></tr></thead>
        <tbody>{compare_rows}</tbody>
      </table>"""
        if compare_rows
        else ""
    )
    return f"""
    <section class="card">
      <h2>Qué cambió vs 3 meses</h2>
      <div class="signals-layout">{signals_html}{compare_html}</div>
    </section>"""


def _trend_svg(data: dict) -> str:
    points = data.get("trend_history") or []
    if not points:
        return '<p class="muted">Sin historial de meses.</p>'
    values = [float(point.get("expenses") or 0) for point in points]
    maximum = max(values) or 1
    width, height = 760, 210
    left, right, top, bottom = 48, 720, 20, 168
    slot = (right - left) / max(len(values), 1)
    bars = []
    labels = []
    for index, point in enumerate(points):
        value = values[index]
        bar_height = max(2, (value / maximum) * (bottom - top))
        x = left + index * slot + slot * 0.2
        y = bottom - bar_height
        color = "var(--accent)" if index == len(values) - 1 else "var(--accent-soft)"
        try:
            year, month_number = str(point.get("month", "")).split("-")
            label = MONTHS_ES.get(int(month_number), month_number)[:3]
        except (ValueError, AttributeError):
            label = str(point.get("month", ""))
        bars.append(
            f'<rect x="{x:.1f}" y="{y:.1f}" width="{slot * 0.6:.1f}" '
            f'height="{bar_height:.1f}" rx="4" fill="{color}"/>'
        )
        labels.append(
            f'<text x="{x + slot * 0.3:.1f}" y="188" text-anchor="middle" '
            f'font-size="9" fill="var(--text-3)">{_e(label)}</text>'
        )
    return f"""
    <svg class="chart" viewBox="0 0 {width} {height}" role="img" aria-label="Gasto mensual">
      <line x1="{left}" y1="{bottom}" x2="{right}" y2="{bottom}" stroke="var(--border)"/>
      {"".join(bars)}
      {"".join(labels)}
    </svg>"""


def _categories_table(data: dict) -> str:
    categories = data.get("all_categories") or []
    total = float(data.get("total_expenses") or 0) or 1
    maximum = max((float(item.get("total") or 0) for item in categories), default=1) or 1
    rows = []
    for index, item in enumerate(categories[:8]):
        value = float(item.get("total") or 0)
        pct = value / total * 100
        color = item.get("color") or "var(--accent)"
        rows.append(
            f"""
            <tr>
              <td><span class="cat-dot" style="background:{_e(color)}"></span>{_e(item.get("name"))}</td>
              <td class="num">{_e(_fmt(value))}</td>
              <td class="num">{pct:.1f}%</td>
              <td>{_bar(value, maximum, _e(color))}</td>
            </tr>"""
        )
    if not rows:
        return '<p class="muted">Sin gastos categorizados.</p>'
    return f"""
    <table class="table">
      <thead><tr><th>Categoría</th><th class="num">Monto</th><th class="num">Peso</th><th>Participación</th></tr></thead>
      <tbody>{"".join(rows)}</tbody>
    </table>"""


def _commitments_block(data: dict) -> str:
    months = data.get("future_by_month") or []
    month_cards = "".join(
        f"""
        <div class="month-card">
          <span>{_e(_month_label(item.get("month")))}</span>
          <strong>{_e(_fmt(item.get("total")))}</strong>
          <small>{_e(item.get("count", 0))} movimientos</small>
        </div>"""
        for item in months[:3]
    )
    items = data.get("future_installments") or []
    rows = "".join(
        f"<li><span>{_e(item.get('date'))}</span><strong>{_e(item.get('description'))}</strong><b>{_e(_fmt(item.get('amount')))}</b></li>"
        for item in items[:5]
    )
    return f"""
    <section class="card">
      <div class="card-head"><h2>Lo que viene</h2><span class="muted">{_e(data.get("future_installments_count", 0))} compromisos · {_e(_fmt(data.get("future_installments_total", 0)))}</span></div>
      {f'<div class="month-grid">{month_cards}</div>' if month_cards else ""}
      {f'<ul class="commit-list">{rows}</ul>' if rows else '<p class="muted">Sin cuotas pendientes.</p>'}
    </section>"""


def _budget_block(data: dict) -> str:
    budgets = data.get("budgets") or []
    if not budgets:
        return ""
    rows = []
    for item in budgets[:8]:
        pct = float(item.get("percentage") or 0)
        status = "bad" if pct >= 100 else "warn" if pct >= 80 else "good"
        rows.append(
            f"""
            <tr>
              <td>{_e(item.get("category_name"))}</td>
              <td class="num">{_e(_fmt(item.get("budget_amount")))}</td>
              <td class="num">{_e(_fmt(item.get("spent")))}</td>
              <td>{_bar(pct, 100, f"var(--{status})")}</td>
              <td class="num {status}">{pct:.1f}%</td>
            </tr>"""
        )
    return f"""
    <section class="card">
      <h2>Presupuesto</h2>
      <table class="table">
        <thead><tr><th>Categoría</th><th class="num">Límite</th><th class="num">Gastado</th><th>Avance</th><th class="num">Estado</th></tr></thead>
        <tbody>{"".join(rows)}</tbody>
      </table>
    </section>"""


def _next_month_block(data: dict) -> str:
    next_month = data.get("next_month") or {}
    events = next_month.get("events") or []
    rows = "".join(
        f"""
        <div class="calendar-row">
          <span class="calendar-date">{_e(str(event.get("date", ""))[5:])}</span>
          <div><strong>{_e(event.get("name"))}</strong><small>{_e(event.get("note"))}</small></div>
        </div>"""
        for event in events[:4]
    )
    reserve = next_month.get("suggested_reserve_display")
    return f"""
    <section class="card">
      <div class="card-head"><h2>Próximo mes</h2><span class="muted">{_e(_month_label(next_month.get("month", "")))}</span></div>
      {f'<div class="calendar">{rows}</div>' if rows else '<p class="muted">Sin fechas relevantes para el próximo mes.</p>'}
      {f'<div class="reserve"><strong>Sugerencia de reserva: {_e(reserve)}</strong><span>Sale de tu promedio de 3 meses y los compromisos; no es una predicción.</span></div>' if reserve else ""}
    </section>"""


def _progress_bar(loan: dict) -> str:
    term = int(loan.get("contract_term_total") or loan.get("term_total") or 0)
    paid = int(loan.get("paid_installments") or 0)
    remaining = int(loan.get("remaining_installments") or 0)
    annulled = int(loan.get("annulled_installments") or 0)
    if term <= 0:
        return ""
    paid_pct = min(100, paid / term * 100)
    remaining_pct = min(100 - paid_pct, remaining / term * 100)
    annulled_pct = min(100 - paid_pct - remaining_pct, annulled / term * 100)
    return (
        '<span class="bar progress"><span class="bar-fill" style="width:'
        f'{paid_pct:.1f}%;background:var(--good)"></span><span class="bar-fill" style="width:'
        f'{remaining_pct:.1f}%;background:var(--accent)"></span><span class="bar-fill" style="width:'
        f'{annulled_pct:.1f}%;background:var(--good-soft)"></span></span>'
    )


def _credits_page(data: dict) -> str:
    credits = data.get("credits") or {}
    if not credits.get("active_count"):
        return ""
    prepayments = credits.get("prepayments") or []
    latest = prepayments[0] if prepayments else None
    impact = (latest or {}).get("impact") or {}
    impact_block = ""
    if latest and impact:
        strategy = "Reducir plazo" if latest.get("strategy") == "reduce_term" else "Bajar cuota"
        unit = latest.get("unit", "ARS")
        payment_diff = (impact.get("payment_after") or 0) - (impact.get("payment_before") or 0)
        balance_diff = (impact.get("balance_before") or 0) - (impact.get("balance_after") or 0)
        impact_block = f"""
        <section class="card">
          <div class="card-head"><h2>Impacto del último adelanto</h2><span class="pill">{_e(strategy)}</span></div>
          <p class="muted">{_e(latest.get("entity"))} · {_e(latest.get("date"))} · {_e(latest.get("amount"))} a capital</p>
          <table class="table compact">
            <thead><tr><th>Concepto</th><th class="num">Antes</th><th class="num">Después</th><th class="num">Diferencia</th></tr></thead>
            <tbody>
              <tr><td>Interés próximo período</td><td class="num">{_e(_fmt_unit(impact.get("next_interest_before"), unit))}</td><td class="num">{_e(_fmt_unit(impact.get("next_interest_after"), unit))}</td><td class="num good">−{_e(_fmt_unit(impact.get("interest_saved_next_period"), unit))}</td></tr>
              <tr><td>Cuota</td><td class="num">{_e(_fmt_unit(impact.get("payment_before"), unit))}</td><td class="num">{_e(_fmt_unit(impact.get("payment_after"), unit))}</td><td class="num">{_e(_fmt_unit(payment_diff, unit))}</td></tr>
              <tr><td>Saldo</td><td class="num">{_e(_fmt_unit(impact.get("balance_before"), unit))}</td><td class="num">{_e(_fmt_unit(impact.get("balance_after"), unit))}</td><td class="num good">−{_e(_fmt_unit(balance_diff, unit))}</td></tr>
              <tr><td>Cuotas</td><td class="num">{_e(impact.get("remaining_installments_before"))}</td><td class="num">{_e(impact.get("remaining_installments_after"))}</td><td class="num">{_e((impact.get("remaining_installments_before") or 0) - (impact.get("remaining_installments_after") or 0))} anuladas</td></tr>
              <tr><td>Ahorro total estimado</td><td class="num">—</td><td class="num">{_e(_fmt_unit(impact.get("total_interest_saved"), unit))}</td><td class="num good">estimado</td></tr>
            </tbody>
          </table>
          <p class="muted">El adelanto se imputa a capital; el interés del próximo período se calcula sobre el saldo nuevo. Comisión: {_e(latest.get("fee"))}.</p>
        </section>"""
    loans = credits.get("loans") or []
    rows = "".join(
        f"""
        <tr>
          <td><strong>{_e(loan.get("type"))}</strong><br><small class="muted">{_e(loan.get("entity"))}</small></td>
          <td class="num">{_e(loan.get("balance"))}</td>
          <td class="num">{_e(loan.get("payment"))}</td>
          <td class="num">{_e(loan.get("next_due_date"))}</td>
          <td class="num">{_e(loan.get("remaining_installments"))}</td>
          <td>{_progress_bar(loan)}</td>
        </tr>"""
        for loan in loans
    )
    return f"""
    <main class="report credits-page">
      <header class="head">
        <div class="brand"><span class="brand-mark">O</span><div><strong>Oikonomia</strong><small>Informe mensual</small></div></div>
        <div class="head-meta"><span>Página 2 de 2</span><strong>{_e(_month_label(data.get("month", "")))}</strong></div>
      </header>
      <h1>Créditos</h1>
      <p class="lead">Deuda total {_e(credits.get("total_debt_display"))} · {_e(credits.get("pending_installments"))} cuotas pendientes · próximo vencimiento {_e(credits.get("next_due_date"))}.</p>
      {impact_block}
      <section class="card">
        <h2>Créditos activos</h2>
        <table class="table">
          <thead><tr><th>Crédito</th><th class="num">Saldo</th><th class="num">Cuota</th><th class="num">Próximo</th><th class="num">Cuotas</th><th>Avance</th></tr></thead>
          <tbody>{rows}</tbody>
        </table>
      </section>
      <footer class="foot"><span>Oikonomia · {_e(_month_label(data.get("month", "")))} · Snapshot read-only</span><span>Página 2 de 2</span></footer>
    </main>"""


_CSS = """
:root { --bg:#f6f5f4; --surface:#fff; --soft:#efeeec; --text:#1c1b1f; --text-2:#5e5c64; --text-3:#77767b; --border:rgba(0,0,0,.1); --accent:#1c71d8; --accent-soft:rgba(28,113,216,.18); --good:#1b6e46; --good-soft:rgba(38,162,105,.35); --warn:#7a4f00; --bad:#a51d2b; }
html[data-theme="dark"] { --bg:#303030; --surface:#424242; --soft:#3a3a3a; --text:#fff; --text-2:#b5b5b5; --text-3:#c0c0c8; --border:rgba(255,255,255,.12); --accent:#8ab4f8; --accent-soft:rgba(138,180,248,.2); --good:#8ff0a4; --good-soft:rgba(143,240,164,.3); --warn:#f5c211; --bad:#ff9a8f; }
* { box-sizing:border-box; }
body { margin:0; background:var(--bg); color:var(--text); font-family:"Source Sans 3","Source Sans Pro","Inter",system-ui,sans-serif; font-size:13px; line-height:1.5; }
.topbar { max-width:920px; margin:0 auto; padding:14px 18px; display:flex; justify-content:space-between; align-items:center; color:var(--text-2); }
.topbar strong { color:var(--text); }
.theme-btn { font:inherit; font-size:11px; font-weight:600; color:var(--text); background:var(--surface); border:1px solid var(--border); border-radius:999px; padding:6px 10px; cursor:pointer; }
.report { max-width:920px; margin:0 auto 28px; background:var(--bg); padding:24px; }
.head { display:flex; justify-content:space-between; align-items:flex-start; gap:20px; padding-bottom:12px; border-bottom:2px solid var(--text); }
.brand { display:flex; align-items:center; gap:8px; font-size:17px; font-weight:700; }
.brand small { display:block; font-size:9px; text-transform:uppercase; letter-spacing:.12em; color:var(--text-3); font-weight:700; }
.brand-mark { width:28px; height:28px; border-radius:8px; background:var(--accent); color:#fff; display:grid; place-items:center; font-weight:800; }
.head-meta { text-align:right; display:flex; flex-direction:column; }
.head-meta span { font-size:9px; text-transform:uppercase; letter-spacing:.1em; color:var(--text-3); font-weight:700; }
h1 { margin:18px 0 4px; font-size:27px; letter-spacing:-.03em; }
h2 { margin:0 0 9px; font-size:14px; letter-spacing:-.01em; }
p { margin:0 0 9px; }
.lead { color:var(--text-2); font-size:13px; line-height:1.6; max-width:760px; }
.novelty { margin:14px 0; padding:10px 13px; border-left:3px solid var(--accent); background:var(--surface); border-radius:0 8px 8px 0; color:var(--text-2); }
.summary { display:grid; grid-template-columns:repeat(4,1fr); background:var(--surface); border:1px solid var(--border); border-radius:12px; margin:14px 0; overflow:hidden; }
.summary > div { padding:11px 13px; border-right:1px solid var(--border); display:flex; flex-direction:column; gap:2px; }
.summary > div:last-child { border-right:0; }
.summary span { font-size:9px; text-transform:uppercase; letter-spacing:.08em; font-weight:700; color:var(--text-3); }
.summary strong { font-size:19px; letter-spacing:-.03em; font-variant-numeric:tabular-nums; }
.summary small { font-size:10px; color:var(--text-2); }
.card { background:var(--surface); border:1px solid var(--border); border-radius:12px; padding:15px 16px; margin:12px 0; break-inside:avoid; }
.analysis-card { padding:18px 20px; }
.card-head { display:flex; justify-content:space-between; align-items:flex-start; gap:12px; }
.muted { color:var(--text-3); font-size:10px; }
.clean { margin:8px 0; padding-left:18px; color:var(--text-2); }
.clean li { margin-bottom:3px; }
.reading { max-width:760px; }
.reading-paragraph { margin:0 0 9px; color:var(--text-2); font-size:13px; line-height:1.65; }
.reading-paragraph:last-child { margin-bottom:0; }
.reading-points { margin:10px 0 0; }
.reading-notes { display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:8px; margin-top:13px; }
.reading-note { padding:9px 11px; border-radius:9px; background:var(--soft); border-left:3px solid var(--text-3); }
.reading-note span { display:block; margin-bottom:3px; color:var(--text-3); font-size:8px; font-weight:800; letter-spacing:.08em; text-transform:uppercase; }
.reading-note p { margin:0; color:var(--text-2); font-size:11.5px; line-height:1.5; }
.reading-note.is-warn { background:color-mix(in srgb,var(--warn) 8%,var(--surface)); border-left-color:var(--warn); }
.reading-note.is-warn span { color:var(--warn); }
.reading-note.is-tip { background:color-mix(in srgb,var(--accent) 6%,var(--surface)); border-left-color:var(--accent); }
.reading-note.is-tip span { color:var(--accent); }
.reading-note.is-next { background:var(--soft); border-left-color:var(--good); }
.reading-note.is-next span { color:var(--good); }
.signals-layout { display:grid; grid-template-columns:repeat(auto-fit,minmax(260px,1fr)); gap:14px; align-items:start; }
.signals { list-style:none; margin:8px 0; padding:0; display:flex; flex-direction:column; gap:5px; color:var(--text-2); }
.signals li { display:flex; gap:7px; align-items:flex-start; }
.signal-dot { width:6px; height:6px; border-radius:50%; background:var(--accent); margin-top:5px; flex-shrink:0; }
.chart { width:100%; height:auto; display:block; margin-top:4px; }
.table { width:100%; border-collapse:collapse; font-size:10.5px; }
.table th { text-align:left; font-size:8px; text-transform:uppercase; letter-spacing:.08em; color:var(--text-3); padding:0 8px 5px 0; border-bottom:1px solid var(--border); }
.table td { padding:5px 8px 5px 0; border-bottom:1px solid var(--border); vertical-align:middle; color:var(--text-2); }
.table tr:last-child td { border-bottom:0; }
.table .num { text-align:right; font-variant-numeric:tabular-nums; white-space:nowrap; }
.table.compact { font-size:9.5px; }
.bar { display:block; width:100%; height:6px; border-radius:99px; background:var(--soft); overflow:hidden; min-width:60px; }
.bar-fill { display:block; height:100%; border-radius:99px; }
.bar.progress { display:inline-flex; gap:1px; width:120px; }
.cat-dot { display:inline-block; width:7px; height:7px; border-radius:2px; margin-right:6px; }
.good { color:var(--good); }
.bad { color:var(--bad); }
.warn { color:var(--warn); }
.month-grid { display:grid; grid-template-columns:repeat(3,1fr); gap:8px; margin:9px 0; }
.month-card { background:var(--soft); border-radius:9px; padding:8px 10px; }
.month-card span { display:block; font-size:8px; text-transform:uppercase; letter-spacing:.08em; font-weight:700; color:var(--text-3); }
.month-card strong { display:block; font-size:14px; font-variant-numeric:tabular-nums; }
.month-card small { font-size:9px; color:var(--text-2); }
.commit-list { list-style:none; margin:0; padding:0; }
.commit-list li { display:grid; grid-template-columns:70px 1fr auto; gap:8px; padding:5px 0; border-bottom:1px solid var(--border); font-size:10.5px; }
.commit-list li:last-child { border-bottom:0; }
.commit-list span { color:var(--text-3); }
.commit-list b { font-variant-numeric:tabular-nums; }
.calendar { display:flex; flex-direction:column; }
.calendar-row { display:flex; gap:10px; padding:6px 0; border-bottom:1px solid var(--border); }
.calendar-row:last-child { border-bottom:0; }
.calendar-date { width:44px; flex-shrink:0; font-size:9.5px; font-weight:700; color:var(--accent); }
.calendar-row strong { display:block; font-size:10.5px; }
.calendar-row small { display:block; font-size:9.5px; color:var(--text-2); }
.reserve { margin-top:9px; padding:9px 11px; border-radius:8px; background:color-mix(in srgb,var(--accent) 7%,transparent); border:1px solid color-mix(in srgb,var(--accent) 18%,transparent); font-size:10px; color:var(--text-2); }
.reserve strong { display:block; color:var(--text); margin-bottom:2px; }
.tip { display:inline-grid; place-items:center; width:12px; height:12px; border-radius:50%; border:1px solid var(--border); color:var(--text-3); font-size:8px; font-weight:700; position:relative; cursor:help; margin-left:3px; background:var(--surface); }
.tip::after { content:attr(data-tip); position:absolute; left:0; top:calc(100% + 5px); z-index:20; width:210px; background:var(--surface); color:var(--text); border:1px solid var(--border); border-radius:8px; padding:7px 8px; box-shadow:0 4px 14px rgba(0,0,0,.15); font-size:9.5px; line-height:1.4; opacity:0; visibility:hidden; transform:translateY(-3px); transition:.14s; pointer-events:none; }
.tip:hover::after,.tip:focus::after { opacity:1; visibility:visible; transform:none; }
.pill { display:inline-flex; align-items:center; border-radius:999px; padding:2px 8px; font-size:9px; font-weight:700; color:var(--good); background:color-mix(in srgb,var(--good) 12%,transparent); }
.foot { display:flex; justify-content:space-between; gap:16px; margin-top:18px; padding-top:8px; border-top:1px solid var(--border); font-size:8.5px; color:var(--text-3); }
.credits-page { page-break-before:always; }
@media print {
  .topbar { display:none !important; }
  body { background:#fff; }
  .report { max-width:none; margin:0; padding:0; background:#fff; }
  .card,.summary { break-inside:avoid; }
  .analysis-card { break-inside:auto; }
  .credits-page { page-break-before:always; }
  .tip::after { display:none; }
  @page { margin:16mm; }
}
@media (max-width:700px) {
  .report { padding:14px; }
  .summary,.month-grid { grid-template-columns:1fr 1fr; }
  .summary > div:nth-child(2) { border-right:0; }
  .summary > div:nth-child(3),.summary > div:nth-child(4) { border-top:1px solid var(--border); }
  .table { font-size:9.5px; }
}
"""


def build_report_export_html(data: dict, user_name: str) -> str:
    """Return a self-contained HTML snapshot of the monthly report."""
    month_label = _month_label(data.get("month", ""))
    credits_page = _credits_page(data)
    footer_pages = "1 de 2" if credits_page else "1 de 1"
    return f"""<!DOCTYPE html>
<html lang="es" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Oikonomia · {_e(month_label)}</title>
<style>{_CSS}</style>
</head>
<body>
<header class="topbar">
  <span><strong>Oikonomia</strong> · Informe mensual</span>
  <div style="display:flex;gap:6px">
    <button class="theme-btn" type="button" onclick="window.print()">Imprimir / PDF</button>
    <button class="theme-btn" id="themeBtn" type="button">Tema oscuro</button>
  </div>
</header>
<main class="report">
  <header class="head">
    <div class="brand"><span class="brand-mark">O</span><div><strong>Oikonomia</strong><small>Informe mensual</small></div></div>
    <div class="head-meta"><span>Período</span><strong>{_e(month_label)}</strong></div>
  </header>
  <h1>{_e(month_label)}</h1>
  <p class="lead">Hecho para {_e(user_name)} · snapshot del {_e(data.get("generated_at", "último cierre"))}. Las acciones y el detalle vivo están en la app.</p>
  {f'<div class="novelty"><strong>Novedad:</strong> {_e((data.get("novelty") or {}).get("message", ""))}</div>' if data.get("novelty") else ""}
  {_summary(data)}
  {_analysis_block(data)}
  {_signals_block(data)}
  <section class="card">
    <div class="card-head"><h2>Cómo viene</h2><span class="muted">Últimos 6 meses</span></div>
    {_trend_svg(data)}
  </section>
  <section class="card">
    <div class="card-head"><h2>A dónde fue</h2><span class="muted">Top 8 categorías</span></div>
    {_categories_table(data)}
  </section>
  {_commitments_block(data)}
  {_budget_block(data)}
  {_next_month_block(data)}
  <footer class="foot"><span>Oikonomia · {_e(month_label)} · Hecho para {_e(user_name)}</span><span>{footer_pages} · snapshot read-only</span></footer>
</main>
{credits_page}
<script>
  (function () {{
    const key = 'oiko-report-theme';
    const root = document.documentElement;
    const saved = (() => {{ try {{ return localStorage.getItem(key); }} catch (e) {{ return null; }} }})();
    const preferred = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    root.dataset.theme = saved || (preferred ? 'dark' : 'light');
    const button = document.getElementById('themeBtn');
    function sync() {{
      button.textContent = root.dataset.theme === 'dark' ? 'Tema claro' : 'Tema oscuro';
    }}
    sync();
    button.addEventListener('click', function () {{
      root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
      try {{ localStorage.setItem(key, root.dataset.theme); }} catch (e) {{}}
      sync();
    }});
  }})();
</script>
</body>
</html>"""
