# Reportes HTML: inline accionable + exportable con Créditos

**Fecha:** 2026-12-11
**Estado:** aprobado por el dueño del producto

## 1. Intención

Reemplazar el reporte mensual PNG/PDF por dos superficies HTML que compartan
los mismos datos y el mismo lenguaje visual de Oikonomia:

- **Inline:** una página dentro de la app, con tabs **Resumen** y **Créditos**,
  análisis de 3 meses, contexto del próximo mes, detalle al hover y acciones
  sugeridas.
- **Exportable:** un HTML autónomo, read-only, con tema claro/oscuro, hover y
  print CSS. Incluye una página 2 de Créditos solo si el usuario tiene créditos
  activos.

La app ya tiene los datos de gastos, presupuestos, préstamos y cuotas. El
reporte no inventa números: las reglas calculan; la IA solo redacta.

## 2. Objetivos

1. Que el reporte se entienda sin abrir gráficos ni tooltips.
2. Que el mes siguiente tenga contexto útil (fechas, compromisos, gastos
   extraordinarios).
3. Que el reporte no repita la misma historia todos los meses: comparar contra
   los últimos 3 meses y destacar solo lo nuevo o lo que persiste.
4. Que un adelanto de capital muestre su impacto real: interés del próximo
   período, cuota, saldo y cuotas anuladas.
5. Mantener el lenguaje Adwaita/GNOME que ya usa la app, sin titulares
   editoriales ni estética de landing.

## 3. No objetivos

- Inversiones: quedan fuera. Mezclar flujo mensual con stock de inversión es
  peras con manzanas.
- Generar PNG/PDF para reportes nuevos. Los reportes viejos con `png_data`
  siguen siendo legibles por compatibilidad.
- Cambiar los reportes de los bots de Telegram/WhatsApp en esta fase.
- Ejecutar acciones destructivas desde el reporte. Las acciones del inline son
  deep links o formularios prellenados; el usuario confirma en el flujo real.

## 4. Experiencia

### 4.1 Inline A - Resumen

- **PageHeader:** mes, subtítulo, acciones Descargar HTML / Imprimir.
- **Tabs:** Resumen / Créditos. Créditos solo aparece si hay créditos activos.
- **SummaryBar:** Gastaste, Ahorraste, Presupuesto, Próximos 30 días. Cada
  número tiene hover/foco con detalle.
- **Novedad del mes:** el strip superior cambia según las señales de 3 meses.
  No es una frase fija.
- **Análisis colapsable:** "Qué pasó", "Qué cambió vs 3 meses",
  "Presupuesto vs real", "La lectura" y un link a las acciones.
- **Cards:** Cómo viene, A dónde fue, Compromisos, Para decidir.
- **Próximo mes:** 2-4 fechas relevantes (feriados, Navidad, Día de la Madre,
  Padre, Niño, vacaciones, clases) y un monto sugerido calculado con el
  promedio de 3 meses. Se etiqueta como sugerencia, no predicción.
- **Hover:** popovers anclados al dato; funcionan con mouse, `Tab` y tap. En
  print, el detalle que importa pasa a una sección visible.

### 4.2 Inline A - Créditos

- **SummaryBar:** deuda total, próxima cuota, cuotas pendientes, último
  adelanto.
- **Impacto del último adelanto:** interés del próximo período antes/después,
  cuota, saldo y cuotas. Chip "Automático".
- **Estrategia automática:** el sistema calcula `reduce_term`; si anula al
  menos una cuota completa, la aplica. Si no, aplica `reduce_installment`.
  El cliente no elige ni manda `strategy`.
- **Comparación:** "Si no alcanza" (bajar cuota) vs "Elegida por el sistema"
  (reducir plazo), con cuota, cuotas y ahorro.
- **Avance:** donut y barra segmentada con pagadas, restantes y anuladas.
- **Proyección:** saldo sin/con adelanto; la línea con adelanto termina antes
  cuando se reduce plazo.
- **Créditos activos:** saldo, cuota, próximo vencimiento y cuotas. Hover con
  las próximas cuotas.
- **Cómo se calcula:** comparación de estrategias y la regla de elegibilidad.

### 4.3 Exportable A

- Un solo HTML autónomo, sin API ni login, con CSS/SVG embebidos.
- Página 1: resumen, lectura, tablas principales.
- Página 2: Créditos, solo si hay créditos activos, con impacto y avance.
- Tema claro/oscuro y hover en pantalla; print CSS para guardar PDF.
- Si no hay créditos, la página 2 no se genera.

## 5. Reglas de negocio

### 5.1 Impacto del adelanto

Antes de mutar la schedule, el backend captura:

- `balance_before`, `payment_before`, `next_interest_before`,
  `total_interest_before`, `remaining_installments_before`.

Calcula las dos estrategias:

- `reduce_installment`: mantiene plazo y baja la cuota.
- `reduce_term`: mantiene la cuota y recalcula el número de cuotas. Se elige
  solo si `remaining_after <= remaining_before - 1`.

Después de aplicar, captura los valores `after`, calcula las diferencias y
guarda en `loan_prepayments`:

`balance_before`, `balance_after`, `payment_before`, `payment_after`,
`next_interest_before`, `next_interest_after`, `interest_saved_next_period`,
`remaining_installments_before`, `remaining_installments_after`,
`total_interest_saved`, `uva_value`.

`strategy` ya existe y guarda el resultado de la auto-selección. El request ya
no acepta estrategia. En UVA, `uva_value` es el valor usado a la fecha del
adelanto para que los ARS históricos sean reproducibles.

### 5.2 Señales de 3 meses

El backend calcula, para cada categoría:

- promedio de los 3 meses cerrados anteriores;
- diferencia del mes contra ese promedio;
- racha de subas/bajas;
- primer cruce de 80/100% de presupuesto;
- gasto único o recurrente nuevo;
- suscripción nueva.

El reporte muestra como máximo 3 señales en el strip y en "Qué cambió". La IA
recibe las señales ya calculadas y solo redacta. El reporte siguiente puede
leer `report_data` anterior para no repetir una recomendación ya resuelta.

### 5.3 Próximo mes

Un calendario determinístico de Argentina (feriados, fechas comerciales,
vacaciones y calendario escolar) devuelve eventos en los próximos 30-45 días.
Se filtran por relevancia:

- feriados y fines de semana largos;
- Día de la Madre/Padre/Niño, Navidad, Año Nuevo, Carnaval, Black Friday;
- inicio/fin de clases y vacaciones si el usuario tiene gasto educativo.

El monto sugerido sale del promedio de 3 meses de la categoría relevante
(ocio/regalos/educación) más los compromisos conocidos. Se muestra como
"sugerencia", nunca como predicción. La IA no inventa fechas ni montos.

## 6. Arquitectura

- **Backend:** `tasks/monthly_report.py` genera `report_data` versión 2. No
  genera PNG para reportes nuevos.
- **Report data v2:** incluye `version`, `signals`, `compare_3m`,
  `next_month`, `credits`, `analysis`, además de los campos actuales.
- **API:**
  - `GET /dashboard/monthly-reports/{month}` devuelve el `report_data`
    almacenado (con control de acceso).
  - `GET /dashboard/monthly-reports/{month}/export` devuelve el HTML autónomo
    como adjunto.
  - `POST /loans/{loan_id}/prepayments` devuelve `prepayment.impact`.
- **Frontend:** la página de reportes abre el detalle inline; el botón
  Descargar HTML usa el endpoint de export. Se elimina la descarga PNG para
  reportes nuevos.
- **Export builder:** Jinja/HTML con CSS y SVG inline; no CDN. Incluye página
  2 de créditos si `credits.active_count > 0`.
- **Hover:** CSS `:hover`, `:focus-within` y `tabindex=0`; popover anclado al
  dato. En print, se reemplaza por una sección de detalle visible.

## 7. Modelo de datos

Migración Alembic sobre `loan_prepayments` con los campos del punto 5.1.
`monthly_reports` no cambia: la versión va en el JSON. El registry de
anonimización declara las columnas nuevas como valores financieros derivados
(`keep`/`computed`, sin PII).

## 8. Verificación

- Backend: tests de auto-selección, reduce_term elegible/no elegible,
  cancelación total, UVA, impacto persistido, señales, calendario y export.
- Frontend: tests de tabs, hover/foco, render de Créditos, descarga HTML y
  ausencia de la pestaña si no hay créditos.
- `./scripts/lint.sh`, `./scripts/verify.sh`, smoke si se tocan routers.
- Gate de migraciones con el fixture anonimizado.

## 9. Fases

1. Fundación: migración + impacto + auto-selección + tests.
2. Report data v2: señales, próximo mes, créditos y tests.
3. Inline A: tab Resumen/Créditos, hover, acciones, descarga.
4. Export A: página 1 + página 2, print, tests.
5. Limpieza: dejar de generar PNG para reportes nuevos, docs y release notes.
