# Budgets

## Overview

The budget system organizes monthly spending into three editable envelopes —
**Necesidades**, **Gustos** and **Ahorro · 20%** — plus per-category budgets
inside the two expense envelopes. The plan is stored as one snapshot per user
and month (`budget_plans` and children), so editing the current or a future
month never rewrites past months.

`budget_groups` and `budgets` are the legacy tables: they are kept intact for
rollback and the legacy endpoints still operate as compatibility shims over the
current month snapshot.

### Monthly Snapshots

- **Cutoff:** first day of the user's oldest snapshot month (`MIN(month)`).
- **Reads never mutate:** reading a month resolves the exact snapshot, else the
  latest snapshot with `month <= M`, else the cutoff snapshot for months before
  the cutoff (read-only). Categories created after the snapshot are included
  virtually with their current `Category.budget_group` mapped (`ahorro` →
  `gustos`) and no budget.
- **Editable:** `editable = (M >= current month) and (M >= cutoff or no plan)`.
  Past months return `409` on write.
- **First plan:** must be the current month. `PUT /budgets/plan` on a future
  month without a plan returns `409`.
- **Copy-forward:** creating a snapshot copies the latest snapshot at or before
  the month (envelopes, currency, category rows) and adds rows for categories
  created after it.
- **Currency:** fixed when the first plan is created (migration uses legacy
  groups/budgets currency, else `ARS`) and inherited by later snapshots.
- **Envelope rule:** for `necesidades` and `gustos`, the sum of active category
  budgets cannot exceed the envelope amount (tolerance `0.01`). The server
  rejects invalid plans atomically with `400` indicating envelope and excess.
- **Category budget:** `NULL` (no budget) or `> 0`. New budgets default to alert
  levels `[0.75, 0.90, 1.0]`; changing a category group updates the editable
  snapshot and `Category.budget_group` without touching past snapshots.

### 20% Umbrella

The 20% (Ahorro) target is the `ahorro` envelope of the month's reference
snapshot. It is measured with:

- **Manual assignments:** date, amount, optional label `ahorro`/`inversion`,
  encrypted free-text note. Dates must be from the first day of the cutoff month
  onward; currency is taken from the plan of the assignment's month.
- **Adelantos (loan prepayments):** read-only capital advances from loans in the
  accepted family scope, using `amount_ars` without fee. UVA advances use the
  recorded/available conversion; rows without a conversion are omitted.

Both are shown **monthly** (selected month) and **accumulated** from the cutoff
month through the end of the selected month, with per-subgroup breakdowns. There
is no accumulated target and the 20% never emits notifications.

### Consumption Alerts

- **Levels:** each snapshot category row carries `alert_thresholds` (default
  `[0.75, 0.90, 1.0]`). One notification fires per crossed level per category
  per month.
- **Scope:** only category budgets in `necesidades`/`gustos` from the current
  month snapshot. Macro-group alerts were removed and the 20% does not notify.
- **Triggers:** realtime on expense creation (API + Telegram bot) plus the daily
  Celery task `check_budget_alerts` (10:00 UTC).
- **Channels:** resolved per user via `notify_user()` and can be disabled with
  the `budget_alerts_enabled` setting.

### Temporal Events

`BudgetEvent` endpoints are unchanged: temporary budgets for date ranges with
linked expenses.

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/budgets/overview?month=` | GET | Main screen data: totals, 3 groups, 20% summary, categories, 6m trend |
| `/budgets/plan` | PUT | Atomically edit envelopes/category budgets of an editable month |
| `/budgets/savings/assignments` | POST | Create manual 20% assignment (`201`) |
| `/budgets/savings/assignments/{id}` | PUT | Update manual 20% assignment |
| `/budgets/savings/assignments/{id}` | DELETE | Delete manual 20% assignment |
| `/budgets` | GET | Legacy shim: active budgets from current snapshot |
| `/budgets` | POST | Legacy shim: create/update category budget |
| `/budgets/{id}` | PUT | Legacy shim by snapshot row id |
| `/budgets/{id}` | DELETE | Legacy shim: clear amount, keep snapshot row |
| `/budgets/summary?month=` | GET | Summary; `total_budget` = necesidades + gustos envelopes |
| `/budgets/suggest?month=` | GET | Suggestions compared against the requested month snapshot |
| `/budgets/groups?month=` | GET | Three snapshot groups; derived percentage; ahorro spent = assigned |
| `/budgets/groups` | POST | Legacy create group shim |
| `/budgets/groups/{id}` | PUT | Legacy update group shim |
| `/budgets/groups/init` | POST | Guarantee current month plan snapshot (`monthly_income` deprecated) |
| `/budgets/config` | GET | Compatibility flag: always `{"ahorro_enabled": true}` |
| `/budgets/category-group/{id}` | PUT | Assign category to necesidades/gustos in current snapshot |
| `/budgets/auto-assign-groups` | POST | Auto-assign categories by keywords (never `ahorro`) |
| `/budgets/events` | GET/POST | Temporal budget events |
| `/budgets/events/{id}` | PUT/DELETE | Update/delete event |
| `/budgets/events/{id}/link-expenses` | POST | Link expenses to event |
| `/budgets/events/{id}/expenses` | GET | Event expenses |

## Configuration

`BUDGET_AHORRO_ENABLED` was removed: the three groups are always present.

## Migration

Budgets schema changes use Alembic only:

- `000000000012_budget_monthly_plans.py` creates the four new tables and seeds
  the current-month snapshot for each existing user from `budget_groups`,
  `budgets` and `categories` (`ahorro` categories map to `gustos`, missing
  `ahorro` group becomes `$0`). It is idempotent and `downgrade()` drops only the
  new tables; legacy data is untouched.

## Related Pages

- [Features](Features.md) — Budget feature overview
- [Telegram Bot](Telegram-Bot.md) — Bot event detection
- [API Reference](API-Reference.md) — Full API docs
