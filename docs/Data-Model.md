# Modelo de datos

> Reescrito el 2026-10-30 contra `src/backend/app/models/`. La versión anterior mostraba 10
> entidades; el esquema real tiene **39 tablas**.

## Cómo leer este documento

Las columnas exactas viven en el código (`app/models/*.py`). Acá se documentan las
relaciones, las decisiones y las invariantes que no se ven en una tabla.

## Núcleo de usuario y grupo

```
User 1───N GroupMember N───1 Group
  │
  ├──N Expense
  ├──N Account 1───N Card 1───N CardClosing
  ├──N Category (auto-referenciada: padre/hijo)
  ├──N Tag N───N Expense (ExpenseTag)
  ├──N BudgetPlan 1───N BudgetPlanGroup
  │                └──N BudgetPlanCategory
  ├──N BudgetSavingsAssignment
  ├──N RecurringExpense
  ├──N ScheduledExpense
  ├──N Investment
  └──N Notification
```

| Tabla | Notas |
|---|---|
| `users` | `is_admin`, `mfa_enabled`, `email_verified`, `force_password_change`, tokens de Google y WhatsApp |
| `groups`, `group_members` | Membresía con `role` y estado `accepted`/`pending`. Los queries de grupo deben filtrar `accepted`. |
| `accounts`, `cards`, `card_closings` | Una cuenta agrupa tarjetas. El cierre define período de facturación y vencimiento. |
| `categories` | Jerárquica (auto-FK), con `budget_group` por defecto (`necesidades`/`gustos`; el valor legacy `ahorro` se mapea a `gustos` al migrar). |
| `expenses` | Entidad central. `is_income` distingue ingreso; `amount` es `Float`. |

## Gastos, cuotas y recurrencia

| Tabla | Rol |
|---|---|
| `expenses` | Gasto o ingreso. Campos cifrados: `description`. `description_hmac` para igualdad exacta. `fx_rate`, `fx_rate_date` y `fx_rate_source` guardan la tasa usada cuando la moneda no es ARS; null significa “sin resolver”, no 1:1. |
| `expense_tags` | N:M entre gasto y tag. |
| `fx_rates` | Tasa diaria por `(date, source, base, quote)`, unique. La escribe la tarea diaria BNA y la consume la conversión de gastos. |
| `recurring_expenses` | Detecta patrones (comercio + monto) y propone confirmar/pausar. Los confirmados (`source=manual`) se materializan cuando llega `next_charge_date`. |
| `scheduled_expenses` | Define un gasto futuro recurrente que se materializa por tarea. |
| `expenses.is_recurring_projection` | `true` mientras el gasto proviene de un recurrente y todavía no fue reconciliado con el resumen real. |

**Invariantes:**

- `is_income` se deriva de la categoría (`is_income_category()`), no se elige a mano.
- Un gasto pertenece a un usuario; el acceso familiar se resuelve consultando el grupo, no
  duplicando la fila.
- `amount` es `Float`, lo que impide comparar por igualdad exacta con seguridad. Migrar a
  `Numeric(12,2)` está trackeado en [#200](https://github.com/cheloim/perExp/issues/200).

## Presupuesto

```
BudgetPlan 1───N BudgetPlanGroup
    │
    └──N BudgetPlanCategory
BudgetSavingsAssignment  (registro manual del 20%)
BudgetEvent              (eventos temporales con fechas)
Legacy: budgets / budget_groups (solo rollback)
```

- `budget_plans` guarda un snapshot mensual por usuario (`user_id`, `month`, `currency`).
  `budget_plan_groups` contiene los tres grupos (Necesidades, Gustos, Ahorro 20%) con montos
  editables a mano; los porcentajes se derivan de esos montos.
- Al abrir un mes nuevo se copia el anterior (copiar-adelante); editar un mes no modifica
  snapshots pasados, que quedan de solo lectura.
- `budget_plan_categories` congela por mes el grupo, presupuesto, `rollover` y niveles de
  alerta de cada categoría. Las categorías creadas después de un snapshot se virtualizan sin
  mutarlo.
- `budget_savings_assignments` registra manualmente los aportes de Ahorro/Inversión (fecha,
  monto, moneda, etiqueta opcional, nota cifrada). Los Adelantos del 20% se derivan de
  `loan_prepayments` (capital sin comisión) y son de solo lectura.
- El 20% se mide mensual (asignado del mes contra la meta del paraguas) y acumulado desde el
  corte (primer día del mes del plan más antiguo) hasta el fin del mes seleccionado; no hay
  meta acumulada.
- No se pide ingreso: la regla 50/30/20 es orientativa y se deriva de los tres montos del plan.
- `BudgetEvent` sigue siendo el presupuesto temporal con fechas y categorías.
- Las tablas legacy `budgets` y `budget_groups` se conservan intactas para rollback y se
  migran al snapshot del mes de estreno.

## Importaciones

```
ImportJob 1───N Expense (creados al confirmar)
```

- `raw_text` está cifrado (hasta 10 MB por fila).
- Estados: `PENDING` → `PROCESSING` → `PREVIEW` → `CONFIRMED` / `FAILED`.
- La confirmación no es idempotente todavía ([#522](https://github.com/cheloim/perExp/issues/522)).

## Inversiones

`investments` guarda posiciones manuales (ticker, cantidad, precio, moneda) y saldos de
efectivo. Los precios se refrescan por tarea (`services/price_refresh.py`), no en el request.

## IA y categorización

| Tabla | Rol |
|---|---|
| `analysis_history` | Historial de consultas al asistente |
| `category_suggestions` | Sugerencias de categoría por descripción |
| `merchant_preferences` | Preferencia aprendida por comercio |
| `categorization_reviews` | Detección de gastos mal categorizados (admin) |

## Administración y auditoría

| Tabla | Rol |
|---|---|
| `audit_logs` | Login, MFA y acciones admin |
| `platform_logs` | Logs de aplicación consultables desde el panel |
| `impersonation_sessions`, `impersonation_messages` | Suplantación con historial |
| `settings` | Configuración global clave/valor |
| `monthly_reports` | Reportes generados, payload cifrado |
| `notifications` | Bandeja por usuario |

## Convenciones de esquema

1. **Toda tabla de dominio tiene `user_id`** con índice, salvo catálogos globales.
2. **Los borrados en cascada se declaran explícitamente**; no se confía en el default.
3. **Los campos con PII usan `EncryptedType`** y, si se buscan, un `*_hmac` acompañante.
4. **Los índices se nombran `ix_<tabla>_<columna>`** y se agregan en la migración, no al
   arrancar.
5. **Los montos deberían ser `Numeric(12,2)`.** Hoy `Float` es deuda conocida.

## Verificar el esquema real

```bash
cd src/backend
python -c "
from app.models import Base
for t in sorted(Base.metadata.tables):
    print(t)
"
```
