# Reportes HTML con Créditos: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reemplazar el reporte mensual PNG/PDF por un reporte inline HTML con tabs Resumen/Créditos y un export HTML autónomo, con impacto persistido de adelantos de capital, señales de 3 meses y contexto del próximo mes.

**Architecture:** El backend calcula un `report_data` versión 2 (señales, calendario, créditos, análisis) y persiste el impacto de cada adelanto en `loan_prepayments`. El frontend renderiza el inline desde ese JSON; un builder Jinja/HTML genera el export autónomo con print CSS. La IA solo redacta sobre señales determinísticas; el cliente no elige la estrategia del adelanto.

**Tech Stack:** FastAPI, SQLAlchemy, Alembic, Celery, React + TanStack Query + TypeScript, Jinja2, pytest, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-11-reportes-html-creditos-design.md`

## Global Constraints

- UI con tokens Adwaita/GNOME existentes; sin CDN ni fuentes externas en el export.
- Español es-AR, montos con `format_money` / `formatMoney`.
- El export debe ser un único HTML autónomo, con tema claro/oscuro, hover por CSS/foco y print CSS.
- Las acciones del reporte son deep links/formularios prellenados; nunca mutan sin confirmación.
- `strategy` ya no se acepta desde el cliente; el backend auto-selecciona.
- Inversiones quedan fuera del reporte.
- Un cambio = una rama + un PR. Commits con `~/.config/opencode/scripts/git-bot-commit.sh`.

## Review Focus

- Un adelanto que no alcanza a anular una cuota no debe reducir el plazo ni dejar una schedule inconsistente.
- Un adelanto total debe cancelar todas las cuotas pendientes y no romper el impacto.
- Un crédito UVA debe guardar `uva_value` y no mezclar ARS con UVA.
- Un reporte sin créditos no debe mostrar la pestaña ni la página 2.
- El hover debe ser accesible por teclado/tap y el print no debe depender de hover.

---

### Task 1: Persistencia del impacto del adelanto

**Files:**
- Create: `src/backend/alembic/versions/000000000009_loan_prepayment_impact.py`
- Modify: `src/backend/app/models/loans.py` (`LoanPrepayment`)
- Modify: `src/backend/scripts/anonymization_registry.py` (`loan_prepayments`)
- Modify: `src/backend/app/schemas/loans.py` (`LoanPrepaymentCreate`, `LoanPrepaymentItem`, `LoanPrepaymentImpact`)
- Test: `src/backend/tests/test_loans_api.py`

**Interfaces:**
- `LoanPrepaymentImpact` (Pydantic): `balance_before: float`, `balance_after: float`, `payment_before: float`, `payment_after: float`, `next_interest_before: float`, `next_interest_after: float`, `interest_saved_next_period: float`, `remaining_installments_before: int`, `remaining_installments_after: int`, `total_interest_saved: float`, `uva_value: float | None`.
- `LoanPrepaymentItem` gains `impact: LoanPrepaymentImpact | None = None`.
- DB columns are nullable for legacy rows and use `Numeric(16, 2)` (money), `Integer` (counts), `Numeric(12, 6)` (`uva_value`).

- [ ] **Step 1: Write the failing API test** that creates a prepayment and asserts `response.json()["prepayment"]["impact"]["interest_saved_next_period"] > 0`.
- [ ] **Step 2: Run it** (`pytest tests/test_loans_api.py -k prepayment -v`) and verify it fails because `impact` is absent.
- [ ] **Step 3: Add the migration, model columns, schema, and registry entries.**
- [ ] **Step 4: Run the test** and verify the response shape; the value can be temporary until Task 2.
- [ ] **Step 5: Commit** (`feat(loans): persist prepayment impact fields`).

### Task 2: Auto-selección y cálculo del impacto

**Files:**
- Modify: `src/backend/app/services/loans.py` (`create_prepayment`, `prepayment_response`, helpers)
- Modify: `src/backend/app/routers/loans.py` (response passthrough if needed)
- Modify: `src/backend/tests/test_loans_service.py`
- Modify: `src/backend/tests/test_loans_uva.py`

**Interfaces:**
- `simulate_fixed_payment(balance: Decimal, tna: Decimal, payment: Decimal) -> list[dict[str, Decimal]]` returns rows until the balance clears; the last row may be smaller.
- `auto_strategy(...)` returns `"reduce_term" | "reduce_installment"`.
- `create_prepayment` returns `(loan, prepayment, installments)` and the prepayment row stores all impact fields.
- `prepayment_response(item)` returns `impact` with the stored values.

- [ ] **Step 1: Write failing service tests** for:
  - a prepayment that annuls at least one cuota -> `strategy == "reduce_term"` and `remaining_after < remaining_before`;
  - a small prepayment that does not annul -> `strategy == "reduce_installment"` and `payment_after < payment_before`;
  - a full prepayment -> `status == "paid_off"`, zero pending, impact with after values zero;
  - UVA -> `uva_value` stored and amounts consistent.
- [ ] **Step 2: Run the tests** and verify they fail.
- [ ] **Step 3: Implement capture-before, both simulation paths, auto-selection, recalculation, and persistence.**
- [ ] **Step 4: Run the tests** and verify pass.
- [ ] **Step 5: Commit** (`feat(loans): auto-select reduce-term or reduce-installment`).

### Task 3: Contrato API y simulador del frontend

**Files:**
- Modify: `docs/specs/openapi.yaml` (`/loans/{loan_id}/prepayments`, `LoanPrepaymentCreate`, `LoanPrepayment`, `LoanPrepaymentImpact`)
- Modify: `src/frontend/src/types/loans.ts`
- Modify: `src/frontend/src/components/loans/loanMath.ts` (`autoPrepaymentStrategy`, `simulateFixedPaymentRows`)
- Modify: `src/frontend/src/components/loans/LoanPrepayment.tsx` (show automatic strategy, no selector)
- Modify: `src/frontend/src/components/loans/LoanDetail.tsx` (result card after confirmation)
- Modify: `src/frontend/src/pages/LoansPage.tsx` (success message with strategy)
- Test: `src/frontend/src/components/loans/LoanPrepayment.test.tsx`
- Test: `src/frontend/src/components/loans/LoanProjection.test.tsx` if projection changes

- [ ] **Step 1: Update the OpenAPI curated spec** and regenerate the client if the endpoint schema is used by orval; otherwise update the manual types.
- [ ] **Step 2: Write failing frontend tests** for auto strategy: $500k annuls 2 (reduce term), a small amount falls back to reduce installment, and the component displays "Reducir plazo" / "Bajar cuota".
- [ ] **Step 3: Implement the auto strategy in `loanMath.ts`, update the simulator and the post-confirmation result card.**
- [ ] **Step 4: Run** `cd src/frontend && npx vitest run src/components/loans/LoanPrepayment.test.tsx`.
- [ ] **Step 5: Commit** (`feat(loans): show automatic prepayment strategy in the UI`).

### Task 4: Calendario estacional y señales de 3 meses

**Files:**
- Create: `src/backend/app/services/seasonal_calendar.py`
- Create: `src/backend/app/services/report_signals.py`
- Create: `src/backend/tests/test_seasonal_calendar.py`
- Create: `src/backend/tests/test_report_signals.py`

**Interfaces:**
- `seasonal_events(start: date, end: date, *, has_education: bool) -> list[dict]` returns `date`, `name`, `kind`, `note`, `suggested_category`.
- `build_signals(month: str, user_ids: list[int], db) -> dict` returns `novelty`, `signals`, `compare_3m`, `category_baseline`.
- Signals are deterministic: `new_high`, `sustained_up`, `sustained_down`, `budget_cross`, `one_off`, `new_recurring`.

- [ ] **Step 1: Write failing tests** for Mother's/Father's/Children's Day dates, a holiday window, school events filtered by `has_education`, and 3-month sustained/budget-cross signals.
- [ ] **Step 2: Run the tests** and verify they fail.
- [ ] **Step 3: Implement the calendar and signals.**
- [ ] **Step 4: Run the tests** and verify pass.
- [ ] **Step 5: Commit** (`feat(reports): add seasonal context and 3-month signals`).

### Task 5: Report data v2

**Files:**
- Modify: `src/backend/app/tasks/monthly_report.py` (`_generate_report_data`, prompt/context)
- Modify: `src/backend/app/services/dashboard_reports.py` (detail/export payloads)
- Create: `src/backend/app/services/report_data_v2.py` (assemble `signals`, `next_month`, `credits`)
- Test: `src/backend/tests/test_monthly_report_signals.py`
- Test: `src/backend/tests/test_monthly_report_loans.py`

**Interfaces:**
- `report_data["version"] == 2`.
- `report_data["signals"]`, `["compare_3m"]`, `["next_month"]`, `["credits"]` are present.
- `credits` includes active loans, pending count, next payment, and the impact of prepayments in the month.
- The LLM prompt receives the signals and the next-month context and is instructed not to repeat prior recommendations.

- [ ] **Step 1: Write failing tests** for the new keys, a report with credits, and a report without credits.
- [ ] **Step 2: Run the tests** and verify fail.
- [ ] **Step 3: Implement the report data assembly and prompt updates.**
- [ ] **Step 4: Run** the monthly report tests.
- [ ] **Step 5: Commit** (`feat(reports): add v2 report data with signals and credits`).

### Task 6: API de detalle y export HTML

**Files:**
- Modify: `src/backend/app/routers/dashboard.py` (`GET /monthly-reports/{month}`, `GET /monthly-reports/{month}/export`)
- Create: `src/backend/app/services/report_export_html.py`
- Create: `src/backend/templates/report_export.html` (or a builder with inline CSS)
- Modify: `docs/specs/openapi.yaml`
- Test: `src/backend/tests/test_report_export.py`

**Interfaces:**
- Detail endpoint returns the stored `report_data` and authorization checks.
- Export endpoint returns `HTMLResponse`/`Response` with `Content-Disposition: attachment; filename="reporte-YYYY-MM.html"`.
- The export includes page 1; page 2 only when `credits.active_count > 0`.
- No external requests; all CSS/SVG inline.

- [ ] **Step 1: Write failing tests** for detail access, missing report 404, export content type/filename, page 2 presence/absence.
- [ ] **Step 2: Run the tests** and verify fail.
- [ ] **Step 3: Implement the endpoints and builder.**
- [ ] **Step 4: Run** the export tests and `python src/backend/scripts/export_openapi.py` if needed.
- [ ] **Step 5: Commit** (`feat(reports): expose inline detail and autonomous HTML export`).

### Task 7: Frontend inline A

**Files:**
- Create: `src/frontend/src/pages/ReportDetailPage.tsx` (or split components under `src/frontend/src/components/reports/`)
- Modify: `src/frontend/src/App.tsx` (route `/reports/:month`)
- Modify: `src/frontend/src/pages/ReportsPage.tsx` (open inline, download HTML)
- Modify: `src/frontend/src/api/client.ts` (get report detail, download export)
- Modify: `src/frontend/src/types/index.ts`
- Create: `src/frontend/src/components/reports/ReportTabs.tsx`
- Create: `src/frontend/src/components/reports/ReportCreditsTab.tsx`
- Create: `src/frontend/src/components/reports/HoverCard.tsx`
- Test: `src/frontend/src/pages/ReportDetailPage.test.tsx`
- Modify: `src/frontend/src/pages/ReportsPage.test.tsx`

- [ ] **Step 1: Write failing tests** for tabs, summary, credits tab visibility, hover/focus, download HTML, and no PNG download.
- [ ] **Step 2: Run the tests** and verify fail.
- [ ] **Step 3: Implement the components and routing, using the Adwaita tokens and the approved mockup.**
- [ ] **Step 4: Run** `cd src/frontend && npx vitest run src/pages/ReportDetailPage.test.tsx src/pages/ReportsPage.test.tsx`.
- [ ] **Step 5: Commit** (`feat(reports): add inline report with credits tab`).

### Task 8: Cierre de export, PNG legacy y verificación

**Files:**
- Modify: `src/backend/app/tasks/monthly_report.py` (stop generating PNG for new reports)
- Modify: `src/backend/app/services/dashboard_reports.py` / `report_image_payload` (legacy only)
- Modify: `src/frontend/src/api/client.ts` / `ReportsPage.tsx` (remove PNG download)
- Modify: `docs/specs/openapi.yaml` (deprecate/remove old download)
- Update: `docs/superpowers/specs/2026-12-11-reportes-html-creditos-design.md` if decisions change
- Test: `src/backend/tests/test_monthly_report_retry.py`, `test_report_export.py`

- [ ] **Step 1: Write/adjust failing tests** for a new report with `png_data is None`, export still works, legacy PNG fallback still works.
- [ ] **Step 2: Run the tests** and verify fail.
- [ ] **Step 3: Stop generating PNG for new reports; keep the legacy endpoint; update the frontend.**
- [ ] **Step 4: Run** `./scripts/lint.sh`, `./scripts/verify.sh`, and the migration fixture gate if available.
- [ ] **Step 5: Commit** (`feat(reports): retire PNG generation for new reports`).

---

## Self-review notes

- Task 1-3 deliver the prepayment foundation end-to-end before the report UI depends on it.
- Task 4-5 produce the deterministic data the inline/export render.
- Task 6-7 are the two HTML surfaces.
- Task 8 removes the old PNG path without breaking legacy rows.
- The only unresolved UX detail is whether the report actions deep-link to prefilled flows; the spec picks deep links for phase 1.
