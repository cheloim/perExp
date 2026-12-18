# Presupuesto mensual con paraguas 20% y editor enfocado

**Fecha:** 2026-12-17
**Estado:** aprobado por el dueño del producto

## 1. Intención

Simplificar `/budget` para que se lea de un vistazo y hacer editable el plan mensual sin pedir
ingresos. El plan se organiza en tres grupos visibles —**Necesidades**, **Gustos** y el **20%**
como paraguas— con montos mensuales editables a mano. Dentro del paraguas 20% se muestran dos
subgrupos:

- **Ahorro/Inversión:** registro manual dentro de `/budget`, independiente de `/investments`.
- **Adelantos:** se alimenta automáticamente de los adelantos de capital de Créditos.

La regla 50/30/20 es orientativa: los porcentajes se derivan de los tres montos que define el
usuario, no se calculan sobre ingresos.

## 2. Objetivos

1. Reducir el ruido visual de `/budget`: sin KPI de promedio diario, sin tarjeta aparte
   “Presupuesto vs gasto”, sin promedios repetidos en cada fila.
2. Editar el plan mensual en un solo lugar: tres sobres + distribución por categoría con
   “sin asignar” y validación en vivo.
3. Congelar los meses pasados: editar un monto no reescribe meses anteriores.
4. Medir el 20% de dos formas: **mensual** (asignado del mes contra la meta del paraguas) y
   **acumulado histórico** (desde 0, hasta el fin del mes seleccionado), sin meta acumulada.
5. Que un adelanto de capital registrado en Créditos impacte directamente en el 20% del mes.
6. Mantener el lenguaje visual Adwaita/GNOME y los componentes existentes de la app.

## 3. No objetivos

- Módulo de ingresos ni pedir ingresos para crear o editar el plan.
- Crear, modificar o reflejar asignaciones en `/investments`; son caminos separados. Asignar a
  Ahorro/Inversión en `/budget` no cambia tenencias ni posiciones.
- Metas acumuladas, metas por subgrupo o metas por categoría dentro del 20%.
- Alertas o notificaciones para el 20%.
- Rediseñar eventos temporales o la vista rápida (`QuickBudget`), más allá de mantenerlas
  funcionando con el nuevo modelo.
- Generar reportes o funcionalidad de inversiones nueva.

## 4. Decisiones de producto confirmadas

- Tres grupos visibles: Necesidades, Gustos y Ahorro (paraguas 20%).
- Los tres montos se cargan a mano y son editables; los porcentajes se derivan de esos montos.
- La única meta mensual es la del paraguas 20%. Ahorro/Inversión y Adelantos no tienen meta
  propia; muestran cuánto suman contra la meta del paraguas.
- Plan mensual por snapshots:
  - Al abrir un mes nuevo, los tres montos de grupo y los presupuestos por categoría arrancan
    copiando el mes anterior.
  - Editar el mes actual/futuro no modifica meses pasados; los meses pasados son de solo lectura.
  - La edición de plan aplica al mes seleccionado; los futuros sin snapshot propio lo heredan al
    leerse/crearse.
- Distribución dentro de Necesidades y Gustos: el sobre manda. Si la suma de presupuestos por
  categoría supera el monto del sobre, el editor avisa en vivo, bloquea el guardado y ofrece un
  botón de un clic para subir el sobre a lo asignado. El servidor también rechaza el guardado.
  El 20% puede superar su meta y se muestra como meta superada/lograda.
- Ahorro/Inversión: registro manual con fecha, monto, nota y etiqueta opcional
  `ahorro`/`inversion`. Fechas permitidas desde el primer día del mes de estreno (corte) en
  adelante, incluido corregir un mes anterior dentro de la funcionalidad; fecha por defecto hoy.
  Se puede editar y eliminar.
- Adelantos: se calculan automáticamente desde `LoanPrepayment` (Créditos), en solo lectura,
  con link a Créditos. Suman el capital adelantado sin comisión (`amount_ars`; en UVA la
  conversión registrada al momento del adelanto). El corte cuenta adelantos desde el primer día
  del mes de estreno.
- Ambos totales del 20%:
  - Mensual: asignaciones manuales del mes + adelantos del mes contra la meta del paraguas.
  - Acumulado: suma histórica desde 0 (desde el corte) hasta el fin del mes seleccionado. Sin
    meta acumulada.
- Vista principal híbrida (Opción A + editor tipo B):
  - Tres tarjetas de grupo con monto editable; la del 20% despliega adentro Ahorro/Inversión,
    Adelantos y acumulado.
  - Lista de categorías limpia con tabs de grupo; el detalle (promedio, evidencia, historial,
    alertas, cambio de grupo, eliminar) vive en el panel de categoría.
  - Lápiz de fila = edición rápida del monto de la categoría, respetando la regla del sobre.
  - “Editar plan” abre un editor enfocado con los tres sobres, la distribución por categoría,
    “sin asignar” y la validación del sobre.
  - Resumen superior con tres métricas: gastos del mes contra la suma de Necesidades + Gustos,
    20% asignado contra la meta, y acumulado del 20% hasta el mes.
  - Se quitan de la vista principal “Promedio diario” y la tarjeta “Presupuesto vs gasto”.
  - Eventos temporales, “Sin presupuesto” y sugerencias quedan como accesos secundarios
    plegados.
- Primer uso sin ingresos: si no hay plan, botón “Armar plan del mes” que abre el editor con los
  tres sobres en 0 y categorías con montos sugeridos por promedio; nunca se pide ingreso.
- Estreno con datos existentes: el mes del estreno se siembra con los presupuestos y grupos
  actuales; si no existe grupo 20% se crea en $0. Los meses anteriores al estreno quedan de solo
  lectura usando el plan del estreno como referencia.
- Categorías hoy marcadas como `ahorro`: al migrar pasan a `gustos`; el 20% se mide únicamente
  con asignaciones manuales y adelantos. El auto-asignado por palabras clave deja de devolver
  `ahorro` (esas categorías van a `gustos`).
- Alertas: siguen solo para presupuestos de categorías de Necesidades/Gustos. Se eliminan las
  alertas de macro-grupos y el 20% no genera notificaciones.
- Se mantiene el congelado por mes del grupo de cada categoría y de sus niveles de alerta,
  además de su monto.

## 5. Modelo de datos

Se crean tablas nuevas; las tablas legacy `budgets` y `budget_groups` se dejan intactas para
rollback y se migran al plan del mes de estreno. `budget_events` no cambia.

### 5.1 `budget_plans`

| Campo | Tipo | Notas |
|---|---|---|
| `id` | Integer PK | |
| `user_id` | FK users, CASCADE, NOT NULL | indexado |
| `month` | String(7) NOT NULL | `YYYY-MM` |
| `currency` | String(3) NOT NULL default `ARS` | moneda del snapshot |
| `created_at` / `updated_at` | DateTime | |

Constraint único `(user_id, month)`.

### 5.2 `budget_plan_groups`

Tres filas por plan (`necesidades`, `gustos`, `ahorro`).

| Campo | Tipo | Notas |
|---|---|---|
| `id` | Integer PK | |
| `plan_id` | FK budget_plans, CASCADE, NOT NULL | indexado |
| `name` | String(20) NOT NULL | `necesidades` \| `gustos` \| `ahorro` |
| `display_name` | String(50) NOT NULL | `Necesidades` / `Gustos` / `Ahorro` |
| `amount` | Float NOT NULL default 0 | monto del sobre o meta 20% |
| `is_active` | Boolean default true | compatibilidad |

Constraint único `(plan_id, name)`. El porcentaje se calcula al responder:
`amount / (suma de los tres amounts) * 100` (0 si la suma es 0).

### 5.3 `budget_plan_categories`

Una fila por categoría del usuario por plan (snapshot mensual; incluye categorías sin
presupuesto para congelar su grupo y alertas).

| Campo | Tipo | Notas |
|---|---|---|
| `id` | Integer PK | |
| `plan_id` | FK budget_plans, CASCADE, NOT NULL | indexado |
| `category_id` | FK categories, CASCADE, NOT NULL | indexado |
| `group_name` | String(20) NOT NULL | `necesidades` \| `gustos` |
| `amount` | Float NULL | `NULL` = sin presupuesto; si no, > 0 |
| `alert_threshold` | Float default 0.80 | legado compatible |
| `alert_thresholds` | Text NULL | JSON de niveles, igual formato actual |
| `rollover` | Boolean default false | compatibilidad |
| `is_active` | Boolean default true | compatibilidad |

Constraint único `(plan_id, category_id)`.

### 5.4 `budget_savings_assignments`

| Campo | Tipo | Notas |
|---|---|---|
| `id` | Integer PK | |
| `user_id` | FK users, CASCADE, NOT NULL | indexado con `date` |
| `date` | Date NOT NULL | fecha del registro |
| `amount` | Float NOT NULL | > 0 |
| `currency` | String(3) NOT NULL default `ARS` | moneda del plan al registrar |
| `label` | String(20) NULL | `ahorro` \| `inversion` \| NULL |
| `note` | EncryptedType NOT NULL default `""` | texto libre cifrado; clasificar en registry |
| `created_at` / `updated_at` | DateTime | |

Index `(user_id, date)`.

### 5.5 Reglas de snapshots mensuales

- El **corte** del usuario es el primer día del mes del snapshot más antiguo (`MIN(month)`).
  La migración crea un plan para cada usuario existente en el mes en que corre (mes de estreno),
  con grupos y presupuestos actuales; los usuarios nuevos crean su primer plan al guardar
  “Armar plan del mes”.
- Leer un mes `M`:
  - Si existe snapshot de `M`, se usa.
  - Si no existe y `M` es posterior al corte, se usa como referencia el último snapshot con
    `month <= M` (incluye categorías nuevas con su `Category.budget_group` mapeado a
    necesidades/gustos y sin presupuesto).
  - Si `M` es anterior al corte, se usa el snapshot del corte como referencia de solo lectura.
  - `editable = (M >= mes actual del servidor) and (M >= corte o no hay plan)`.
- Guardar el plan de `M` (`PUT /budgets/plan`) requiere `editable`; si no existe snapshot de `M`,
  se crea copiando el último snapshot con `month <= M` (o plan vacío si es el primero) y luego
  se aplican los cambios. Los meses anteriores nunca se modifican.
- Al crear un snapshot nuevo se agregan filas para todas las categorías actuales del usuario
  que falten en el snapshot base, con su `group_name` tomado de `Category.budget_group`
  (`necesidades`/`gustos`; `ahorro` se mapea a `gustos`) y `amount = NULL`.
- Cambiar el grupo de una categoría actualiza el snapshot del mes editable y también
  `Category.budget_group` como valor por defecto para categorías nuevas; los snapshots pasados
  no se tocan.
- Los eventos temporales siguen igual.

### 5.6 Reglas del 20%

- Meta mensual = `budget_plan_groups.amount` del grupo `ahorro` del snapshot de referencia del
  mes.
- `asignado_mes` = suma de `budget_savings_assignments` del usuario con fecha en el mes (siempre
  ≥ corte) + suma de adelantos de capital de préstamos del ámbito visible del usuario
  (`scoped_user_ids_for`) con fecha en el mes y ≥ corte.
- `ahorro_inversion_mes` = solo asignaciones manuales del mes (sin importar etiqueta).
- `adelantos_mes` = solo adelantos de capital del mes.
- `acumulado` = suma de asignaciones manuales + adelantos desde el primer día del mes de corte
  hasta el último día del mes seleccionado. Se calcula también desglosado por subgrupo.
- Adelantos: monto = `amount_ars` del `LoanPrepayment` sin `fee`; si el plan está en USD, se
  convierte con la tasa de respaldo habitual (`resolve_fallback_rate`). En UVA se usa la
  conversión registrada al momento del adelanto. Registros sin `amount_ars` caen a la conversión
  disponible del préstamo (`uva_value`/tasa) o se omiten de forma explícita, nunca se inventa.
- Las asignaciones manuales se guardan en la moneda del plan de referencia de su fecha; al
  responder un mes se convierten a la moneda del plan de ese mes con el mismo helper de FX.
- No hay meta acumulada ni notificaciones por el 20%.

### 5.7 Reglas de presupuestos por categoría y alertas

- `amount` por categoría es `NULL` (sin presupuesto) o > 0.
- Niveles por defecto para presupuestos nuevos: `[0.75, 0.90, 1.0]`; validación actual de 1–5
  niveles en `(0, 2]`.
- En cada guardado se valida que, para `necesidades` y `gustos`, la suma de `amount` de las
  categorías del grupo en ese snapshot sea `<=` el monto del sobre (tolerancia 0.01). Si no,
  HTTP 400 con mensaje claro (indicando grupo y exceso) y sin persistir cambios parciales.
- Alerta de consumo y tarea diaria leen el snapshot del mes actual. No se emiten alertas de
  macro-grupos. `existing_alert_levels` se mantiene por categoría/mes como hoy.

## 6. API

Se mantiene el prefijo `/budgets`, auth JWT obligatoria y scope del usuario autenticado.

### 6.1 Nuevos endpoints principales

#### `GET /budgets/overview?month=YYYY-MM`

Devuelve todo lo necesario para la pantalla principal y el panel del 20%. `month` es opcional;
por defecto el mes actual.

```ts
BudgetOverviewResponse {
  month: string;                    // YYYY-MM
  currency: string;                 // ARS | USD
  has_plan: boolean;                // false => estado vacío "Armar plan del mes"
  editable: boolean;
  cutoff_month: string | null;
  fx_rate?: number | null;
  fx_rate_date?: string | null;
  fx_rate_source?: string | null;
  totals: {
    expense_budget: number;         // necesidades + gustos del snapshot
    expense_spent: number;          // gasto del mes en categorías necesidades/gustos
    expense_percentage: number;     // 0..n; 0 si expense_budget = 0
    expense_remaining: number;      // expense_budget - expense_spent (puede ser negativo)
  };
  groups: BudgetOverviewGroup[];    // exactamente 3: necesidades, gustos, ahorro
  savings: BudgetSavingsSummary;
  categories: BudgetSummaryItem[];  // misma forma actual (padres/hijos, avg, meses, status)
  trend_6m: BudgetTrendPoint[];
}

BudgetOverviewGroup {
  name: "necesidades" | "gustos" | "ahorro";
  display_name: string;
  amount: number;                   // sobre o meta 20%
  percentage: number;               // derivado de la suma de los 3 amounts
  spent: number;                    // needs/gustos: gasto; ahorro: savings.assigned
  status: "ok" | "warning" | "exceeded" | "no_budget";
  budgeted_categories: number;      // suma de budgets de categorías del snapshot
  unassigned: number;               // amount - budgeted_categories (needs/gustos; 0 ahorro)
}

BudgetSavingsSummary {
  target: number;
  assigned: number;
  percentage: number;               // 0 si target = 0
  remaining: number;                // target - assigned (puede ser negativo)
  met: boolean;                     // target > 0 && assigned >= target
  ahorro_inversion: { assigned: number; accumulated: number };
  adelantos: { assigned: number; accumulated: number };
  accumulated: number;
  cutoff_month: string | null;
  manual_assignments: BudgetSavingsAssignment[]; // del mes seleccionado
  prepayments: BudgetSavingsPrepayment[];        // del mes seleccionado, solo lectura
}

BudgetSavingsAssignment {
  id: number; date: string; amount: number; currency: string;
  label: "ahorro" | "inversion" | null; note: string;
}

BudgetSavingsPrepayment {
  id: number; loan_id: number; date: string; amount: number; // en moneda del plan
  loan_label: string;
}
```

- `categories` usa `BudgetSummaryItem` actual, con `budget_group` del snapshot
  (`necesidades`/`gustos`), `budget_amount` del snapshot, `avg_monthly`,
  `months_with_data` y `status` como hoy. `has_plan=false` devuelve grupos con montos 0,
  categorías con gasto del mes si existen, `savings` en ceros y `manual_assignments`/`prepayments`
  vacíos.

#### `PUT /budgets/plan`

Body:

```json
{
  "month": "2026-12",
  "groups": { "necesidades": 1500000, "gustos": 900000, "ahorro": 600000 },
  "categories": [
    { "category_id": 12, "group_name": "necesidades", "amount": 348100,
      "alert_thresholds": [0.75, 0.9, 1.0] }
  ]
}
```

- Todos los campos internos son opcionales; solo se aplican los presentes.
- `groups` actualiza montos del snapshot (debe tener valores finitos >= 0).
- `categories[i].amount = null` elimina el presupuesto de la categoría (conserva la fila de
  snapshot); `amount` numérico debe ser > 0. `group_name` solo `necesidades`/`gustos`.
  `alert_thresholds` usa la normalización actual; si se omite no cambia. Categoría nueva en el
  snapshot con presupuesto sin thresholds usa `[0.75, 0.90, 1.0]`.
- Aplica todo atómicamente; valida pertenencia de categorías al usuario y `editable`; valida la
  regla del sobre por grupo; devuelve `400` con mensaje legible si falla o `409` si el mes está
  congelado.
- Respuesta: `BudgetOverviewResponse` actualizado del mes.
- El lápiz de fila y el editor usan este mismo endpoint.

#### Asignaciones manuales del 20%

- `POST /budgets/savings/assignments` body:
  `{ date: "YYYY-MM-DD", amount: number, label?: "ahorro"|"inversion"|null, note?: string }`.
  Requiere plan y `date >= primer día del cutoff_month`; `amount > 0`; moneda tomada del plan de
  referencia del mes de la fecha. Devuelve `BudgetSavingsAssignment` (201).
- `PUT /budgets/savings/assignments/{id}`: actualiza fecha/monto/label/note con las mismas
  validaciones y scope del usuario. Devuelve `BudgetSavingsAssignment`.
- `DELETE /budgets/savings/assignments/{id}`: elimina solo del usuario; devuelve `{"ok": true}`.
- El guardado de plan no es requisito para editar asignaciones de un mes pasado dentro del
  corte; los meses pasados solo congelan el plan (montos de grupos/categorías).

### 6.2 Compatibilidad y consumidores existentes

- `GET /budgets/summary?month=` se adapta al snapshot del mes; misma forma actual. `total_budget`
  = suma de sobres de Necesidades + Gustos; `total_spent` = gasto en esas categorías;
  `total_percentage` = spent/budget; `categories`/`trend_6m` como hoy. `QuickBudget` sigue
  funcionando.
- `GET /budgets/groups?month=` devuelve los tres grupos desde el snapshot (con
  `BudgetGroupResponse`; `id` = id de `budget_plan_groups`; `percentage` derivado; `spent` del
  grupo; ahorro `spent` = asignado; `available` = amount - committed). `QuickBudget` sigue
  funcionando.
- `GET/POST/PUT/DELETE /budgets` (legacy) operan como shims sobre el snapshot del mes actual
  (con las mismas validaciones de sobre y congelado); `BudgetResponse.id` es el id de la fila
  `budget_plan_categories`. Se actualizan los tests que creen modelos legacy directos.
- `GET /budgets/groups/init`: `monthly_income` pasa a opcional/deprecado; crea/garantiza el plan
  vacío del mes actual (sin usar ingresos). `GET /budgets/config` devuelve
  `{"ahorro_enabled": true}` por compatibilidad; se elimina la lógica del flag
  `BUDGET_AHORRO_ENABLED`.
- `PUT /budgets/category-group/{category_id}` y `POST /budgets/auto-assign-groups` actualizan el
  snapshot del mes actual y `Category.budget_group`, solo con `necesidades`/`gustos`.
- `GET /budgets/suggest?month=` compara contra el snapshot del mes solicitado (default actual).
- `BudgetEvent` endpoints no cambian.
- Tareas/reportes (`tasks/budgets.py`, `services/budget_helpers.py`, `services/bot_reports.py`,
  `tasks/monthly_report.py`) leen snapshots mensuales; en reportes el grupo ahorro muestra monto
  y asignado como `spent`.
- `docs/specs/openapi.yaml` curado se actualiza con endpoints/esquemas nuevos y se regenera el
  cliente (`npm run generate:api` + prettier) para que pase `test_openapi_contract.py`.

## 7. Experiencia frontend

### 7.1 `/budget` principal (híbrido A)

- **PageHeader:** título “Presupuesto”, subtítulo mes · moneda · “Plan mensual”; acciones:
  `PeriodNavigator`, ayuda (`?` existente), botón primario **Editar plan** (deshabilitado/
  oculto en meses pasados) y menú secundario para “Nuevo evento”.
- **Resumen superior:** tres métricas compactas —gastos del mes vs presupuesto de Necesidades +
  Gustos; 20% asignado vs meta; acumulado del 20% hasta el mes seleccionado—. Sin “Promedio
  diario” ni tarjeta aparte “Presupuesto vs gasto”.
- **Tres tarjetas de grupo:** Necesidades, Gustos, Ahorro · 20%. Cada una con porcentaje
  derivado, monto editable (lápiz abre editor o edición con validación de sobre), barra de
  progreso y estado. La tarjeta 20% muestra además Ahorro/Inversión, Adelantos y acumulado
  histórico; se puede abrir el detalle del 20%.
- **Lista de categorías:** tabs Necesidades / Gustos / Sin presupuesto; filas limpias con nombre,
  barra, gastado/presupuesto y porcentaje/estado; sin promedio ni evidencia repetidos. Lápiz de
  fila = edición rápida inline del monto (respetando el sobre; si se pasa, muestra el faltante y
  ofrece “Subir sobre y guardar”). Clic en fila/categoría abre el panel lateral de categoría.
- **Panel de categoría:** conserva gastos del mes e incorpora/resume promedio, meses con datos
  (evidencia), niveles de alerta, cambio de grupo (Necesidades/Gustos) y eliminar presupuesto.
  Solo editable si el mes es editable.
- **Accesos secundarios plegados:** “Sin presupuesto” con sugerencias por promedio y “Eventos
  temporales” con su UI actual. Se mantiene el panel de ayuda existente adaptado al nuevo modelo.
- **Estado vacío (`has_plan = false`):** botón “Armar plan del mes” abre el editor con los tres
  sobres en 0 y sugerencias de categorías por promedio; nunca pide ingresos.
- **Meses pasados:** tarjetas y categorías en solo lectura (sin lápices ni “Editar plan”); el
  panel del 20% sigue permitiendo registrar/editar asignaciones con fecha dentro del rango
  permitido.

### 7.2 Editor “Editar plan”

Modal/diálogo enfocado (patrón Dialog existente, focus trap, a11y):

- Tres campos de monto editables: Necesidades, Gustos, Ahorro · 20%, con porcentaje derivado en
  vivo.
- Distribución por categoría para Necesidades y Gustos: inputs de monto por categoría del grupo,
  agregar categoría/quitar presupuesto, y resumen “Asignado $X de $Y · Sin asignar $Z”.
- Si la suma de categorías supera el sobre: aviso en vivo (“Te pasaste $X del sobre de …”),
  botón **Subir sobre a $asignado** por grupo y **Guardar** deshabilitado hasta resolver.
- La meta 20% no se reparte entre categorías; puede quedar por debajo/encima de lo asignado sin
  bloquear.
- Guardar envía un único `PUT /budgets/plan`; invalida overview/summary/groups/suggestions y
  cierra con feedback. Cancelar no persiste.
- En meses pasados el editor no se abre.

### 7.3 Panel del 20%

Se abre desde la tarjeta/“Ver detalle”:

- Cabecera con meta, asignado, porcentaje, restante y acumulado hasta el mes.
- Desglose Ahorro/Inversión y Adelantos del mes + acumulados por subgrupo.
- Lista de asignaciones manuales del mes (fecha, etiqueta opcional, monto, nota, editar/eliminar)
  y botón **Registrar** que abre diálogo con fecha (default hoy), monto (CurrencyInput), etiqueta
  opcional (Ahorro / Inversión / sin etiqueta) y nota.
- Lista de adelantos del mes en solo lectura (fecha, monto, `loan_label`) con link a Créditos.
- Si no hay plan todavía, el registro manual explica que primero hay que armar el plan.

### 7.4 Detalles visuales

- Seguir tokens/componentes Adwaita existentes (`PageHeader`, `Dialog`, `ConfirmDialog`,
  `Select`, `CurrencyInput`, `SummaryBar`/tarjetas, `ActionMenu`, `ChartCard` solo si hace falta).
- Sin emojis decorativos nuevos; iconos vía `SymbolicIcon`/`getCategoryIcon`.
- Estados de carga/error con `QueryState`/banners actuales; invalidación TanStack Query clara.
- Responsive: tarjetas apiladas en móvil, tabs desplazables, modales/panels adaptados.
- Se actualizan tests de `BudgetPage`, `BudgetPage.status`, e2e smoke/a11y/network-errors que
  mockean `/api/budgets/*` para el nuevo endpoint/overview y flujos.

## 8. Migración y anonimización

- Nueva revisión Alembic en `src/backend/alembic/versions/` (posterior a `000000000011`), con
  `upgrade()` y `downgrade()` funcionales e idempotentes.
- Crea las cuatro tablas/índices/constraints nuevas y migra datos:
  - Para cada usuario existente crea `budget_plans` del mes actual con `currency` de sus grupos/
    presupuestos (default ARS), y `budget_plan_groups` de necesidades/gustos/ahorro tomando
    `budget_groups` existentes (ahorro ausente = 0).
  - Crea `budget_plan_categories` para todas las categorías del usuario con `group_name` del
    `Category.budget_group` actual (`ahorro` → `gustos`), `amount`/alertas/rollover del `Budget`
    activo si existe; sin presupuesto = `amount NULL`.
  - No borra ni modifica tablas legacy `budgets`/`budget_groups`; la app nueva usa las tablas
    nuevas. `downgrade` elimina las tablas nuevas.
- Clasificar todas las columnas nuevas en `src/backend/scripts/anonymization_registry.py`
  (PII/financiero: `note` cifrado; ids/amounts/dates/enums en `keep`, etc.). Actualizar
  `docs/specs/architecture/data-model.md`, `docs/Budgets.md`, `docs/specs/features/budgets.spec.yaml`,
  `docs/Configuration.md` (flag de ahorro ya no aplica) y changelog de la spec.
- Dependencia `alembic` gate se cubre con fixture; verificar `downgrade`/`upgrade` en tests.
- Tests backend nuevos/actualizados: snapshots mensuales/copy-forward/pasado congelado,
  validación de sobres y 400/409, 20% manual+adelantos+acumulado/corte/moneda, scope de usuario,
  migración, overview/summary/groups/CRUD legacy, alertas solo categorías, OpenAPI contract.
- No se agregan dependencias nuevas; no rebuild de containers (solo código + migración Alembic).

## 9. Reparto paralelo sugerido

1. **Backend** (`feat/budgets-monthly-plan-backend`): modelos, migración, servicios, routers,
   schemas, OpenAPI curado + regeneración de cliente generado, tareas/reportes consumidores,
   registry de anonimización, docs backend, tests backend. Corre ruff/mypy; no pytest en paralelo
   (lo corre el coordinador al integrar).
2. **Frontend** (`feat/budgets-monthly-plan-frontend`): cliente manual `api/client.ts`, tipos
   `types/index.ts`, rediseño `BudgetPage.tsx` y componentes nuevos (editor, detalle 20%, panel
   categoría, asignación), tests Vitest y mocks e2e de presupuesto. Consume el contrato de §6 sin
   tocar archivos generados de orval ni backend.
3. **Integración:** merge `--no-ff` de ambas ramas en `integration/budgets-redesign`, resolver
   conflictos una vez, correr `./scripts/verify.sh` una vez y `./scripts/smoke.sh` si
   corresponde, PR único a `main` (revisión obligatoria).

## 10. Decisiones del builder (resueltas tras builder-check)

- **Primer snapshot y corte:** el primer plan de un usuario nuevo debe ser el **mes actual**.
  `GET /budgets/overview` no crea nada (`has_plan=false`); `PUT /budgets/plan` con un mes futuro
  sin plan previo devuelve 409/400 indicando armar primero el plan del mes actual. El endpoint
  legacy `POST /budgets/groups/init` puede crear el plan vacío del mes actual solo si se invoca
  explícitamente (compatibilidad); no se llama desde la UI nueva. El corte queda fijado por el
  snapshot más antiguo.
- **Moneda del plan:** la moneda se fija al crear el primer plan (en migración, la moneda
  existente de grupos/presupuestos; si no hay, `ARS`) y se copia a los meses siguientes. No se
  edita desde la UI ni desde `PUT /budgets/plan` en esta iteración; los endpoints legacy validan
  que la moneda coincida con la del plan. Las asignaciones/adelantos se convierten a la moneda
  del plan del mes con el helper FX existente.
- **Categorías creadas después de un snapshot:** las lecturas **nunca** mutan snapshots. Si una
  categoría actual no tiene fila en el snapshot de referencia (porque se creó después), se
  incluye virtualmente en la respuesta con su `Category.budget_group` actual mapeado
  (`ahorro` → `gustos`), `amount = NULL`, sin alertas congeladas, y sin escribir nada. Al crear
  un snapshot nuevo o editar el plan de un mes editable se agregan las filas faltantes para las
  categorías actuales.
- **Eliminación de categoría:** se acepta el `ON DELETE CASCADE` en
  `budget_plan_categories.category_id`; si se elimina una categoría, sus filas históricas
  desaparecen con ella. No se archiva una copia de categorías eliminadas en esta iteración.

## 11. Lo que queda a decisión del builder

- Componentización exacta de `BudgetPage.tsx` y nombres de subcomponentes.
- Redacción exacta de mensajes de error/validación en español rioplatense.
- Detalle de implementación de conversión FX de adelantos/asignaciones reutilizando
  `services/aggregation.py`/`budget_spending.py`.
- Estrategia fina de índices/consultas SQL para acumulados y snapshots (siempre acotada y sin
  N+1).
- Cualquier ajuste mínimo de UI para mantener a11y y tests existentes sin cambiar decisiones de
  producto de §4.
