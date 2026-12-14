# Feature: Quick View for Telegram Mini App

## Overview

When the Telegram Mini App opens, it now renders a lightweight Quick View instead of the full SPA. The user can switch to the full platform at any time within the same session. On the next open, it always starts in Quick View.

## Architecture

```
App.tsx
  ├── isTelegramWebApp() && quickView → QuickViewLayout
  │     ├── Header (N logo + "Plataforma completa" button)
  │     ├── QuickSummary  ← lazy
  │     ├── QuickBudget   ← lazy
  │     ├── QuickUpcoming ← lazy
  │     ├── FAB "+" → ExpenseModal (existing)
  │     └── Bottom pills (🏠 Resumen | 📊 Presupuesto | 📓 Próximos)
  └── else → MainLayout (full SPA)
```

## Files

| File | Purpose |
|---|---|
| `src/layouts/QuickViewLayout.tsx` | Shell: header, bottom pills, FAB, Suspense. Tabs via lazy imports. `onSwitchToFull` callback. |
| `src/pages/quick/QuickSummary.tsx` | Stable KPIs (gasto del mes ARS-equivalente + USD, comparación vs. mismo día/mes anterior), insight, top categories with bars, comparison card, top accounts and recent expenses with date. Uses `getDashboard()` + `getTagSummary()` + `getExpenses()`. |
| `src/pages/quick/QuickBudget.tsx` | Total budget progress, daily average with month projection, 50/30/20 groups, categories with limit and the currency returned by the summary. Uses `getBudgetGroups()` + `getBudgetSummary()`. |
| `src/pages/quick/QuickUpcoming.tsx` | Cuotas/programados/recurrentes in the next 30 days grouped by month, plus a “Sin fecha” block excluded from the total. Uses `getScheduledSummary()` + `getRecurringExpenses()`. |
| `src/App.tsx` | Conditional: `isTelegramWebApp() && quickView` → QuickViewLayout, else MainLayout. Session-only state resets on close. |

## Behavior

- **Default**: Quick View on open; the last mode (quick/full) persists in `sessionStorage` for the session and resets when the Mini App closes.
- **Switch**: "Plataforma completa" button → full MainLayout. The native Telegram BackButton and the mobile header’s back action return to Quick View.
- **FAB**: "+" opens the existing `ExpenseModal` (same component as desktop)
- **BackButton**: hidden in Quick View (Telegram closes the app); shown in full mode to return to Quick View.
- **Theme**: already applied by `initTelegramWebApp()` before render; `.tg-webapp` is added for the top safe area even when `initData` is present.
- **Auth**: already handled by `telegramAutoLogin()` → JWT stored in localStorage. Without a token, the prompt sends the user to `/login` instead of calling an authenticated deep-link endpoint.
- **Errors**: each tab has a recoverable error state with a retry action.

## Data Sources

All endpoints are existing, group-aware, no backend changes:

| Tab | API | Client function |
|---|---|---|
| Resumen | `GET /dashboard/summary` | `getDashboard()` |
| Presupuesto | `GET /budgets/groups`, `GET /budgets/summary` | `getBudgetGroups()`, `getBudgetSummary()` |
| Próximos | `GET /dashboard/scheduled-summary`, `GET /recurring` | `getScheduledSummary()`, `getRecurringExpenses()` |
| Alta | `POST /expenses` | `createExpense()` |

## Verification

```bash
cd src/frontend
npm run lint
npx prettier --check src/layouts/ src/pages/quick/
npm run typecheck
```

## Related

- Closes #202
- MiniAppPhoneMockup in `FeatureMockups.tsx:321` served as design spec
- Bot reports (#208) cover the "native quick view in chat" option; this covers the Mini App lightweight mode
