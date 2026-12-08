# Fase 2 — Mocks de unificación visual

Prototipo estático para revisar la fase 2 de Oikonomia. **No es código de producción** y
todos los datos son ficticios. La base es GNOME HIG/Adwaita, los tokens de
`docs/Design-System.md` / `src/frontend/src/index.css` y la referencia visual de Créditos
(issue #706, rama `loans-ui-reference`). Del mockup de Créditos se toma sólo la jerarquía y
el espaciado: no se copiaron HTML, CSS, datos ni funciones.

## Archivos

- `index.html`: viewer del prototipo y las pantallas.
- `styles.css`: tokens, componentes y responsive. Los valores salen del design system real.
- `README.md`: este documento.
- Capturas de verificación: `/tmp/opencode/ui-audit/phase2-mock-*.png` (no versionadas).

## Cómo verlo

El visor no necesita build. Los iframes de la vista mobile sí necesitan HTTP:

```bash
cd docs/design/phase2
python3 -m http.server 8000
# http://localhost:8000/
```

Parámetros útiles:

| URL | Qué muestra |
| --- | --- |
| `?screen=dashboard` | Dashboard propuesto |
| `?screen=categories-a` | Categorías, alternativa A (donut + lista) |
| `?screen=categories-b` | Categorías, alternativa B (barras + detalle, recomendada) |
| `?screen=chart-card` | Anatomía, estados y paleta del ChartCard |
| `?screen=mobile` | Showcase mobile con iframes a 390 px |
| `&capture=1` | Oculta el chrome del documento (para capturas) |
| `&flatten=1` | En capturas full-page, baja la barra inferior mobile al final |
| `&rail=1` | Sidebar en rail de 64 px |

## Principios de unificación

1. **Una pantalla, una historia.** KPIs → tendencia → composición → detalle. El mismo dato
   no aparece dos veces con formatos distintos.
2. **Un solo `ChartCard`.** Header con título, contexto y acciones; cuerpo de gráfico;
   leyenda fuera del plot; footer con nota o estado. Los estados no mueven el header.
3. **El título se escribe una vez.** El título de la card es el único título del gráfico; el
   plot no repite textos, sólo ejes y datos.
4. **La leyenda nunca tapa el dibujo.** Va debajo o al costado, dentro de la card pero fuera
   del área de dibujo. Si el gráfico tiene labels directos (barras horizontales), no necesita
   leyenda.
5. **Color con significado, nunca solo.** La paleta de categorías es estable. Siempre hay
   nombre, monto, ícono o porcentaje acompañando al color. Los estados usan
   `--color-*-text` para texto y la variante sin sufijo para rellenos.
6. **Densidad predecible.** Escala de 4 px, cards de 12 px de radio, gaps de 16 px y un
   máximo de dos cards principales por fila en desktop. En mobile, una columna.
7. **Estados explícitos.** Loading con la forma del gráfico, empty con acción y error con
   retry. El header, el título y la altura del plot quedan estables.
8. **Mobile no es un desktop angosto.** El sidebar se convierte en header + barra inferior;
   las listas se apilan; los labels mantienen 12 px y no hay scroll horizontal.

## Decisiones de layout

- **Sidebar**: blanco en tema claro, 248 px fijado y 64 px en rail. Grupos **Principal**,
  **Avisos** y **Herramientas**; la cuenta queda en el footer. La fase 1 dejó Reportes en
  Herramientas; este mock propone moverlo a Principal porque es un destino de análisis, no
  una utilidad. Asistente sigue en Herramientas. En rail, el pin sigue visible para volver a
  fijar.
- **Contenido**: padding 32 px desktop / 16 px mobile, ancho máximo 1360 px, grilla de 12
  columnas con gap de 16 px. Dashboard usa filas 7/5 y Categorías un master-detail 7/5.
- **Dashboard**: 4 KPIs (total, deuda de tarjetas, cuotas del mes, variación). Se quitan
  Inversiones y Créditos. Después: evolución del gasto, dona de categorías, medios de pago
  y top comercios. El después está en el mock; el antes es la UI actual (5–6 KPIs, pie +
  treemap, títulos adentro de los plots).
- **Categorías**: una barra de resumen de 4 métricas en lugar de 3 cards grandes, y una
  lista ordenada como elemento principal. El detalle aparece al costado en desktop y debajo
  en mobile.
- **Mobile**: header de 56 px, barra inferior de 56 px + safe area, targets de 44 px,
  resumen en 2×2 y cards en una columna. El contenido reserva padding inferior para que la
  barra fija no tape el final.

## Tipografía, color y espaciado

- **Tipografía**: Inter/Cantarell/system. `h1` 28 px (24 mobile); título de card 15 px;
  cuerpo 14 px; metadata 12 px; montos KPI 23 px (19 mobile). Números tabulares en montos y
  porcentajes. **Nada visible por debajo de 12 px**; los montos de lectura (KPI, listas,
  tooltip) van a **14 px o más**. Los ticks de eje son metadata de 12 px.
- **Color**: tokens reales. `--primary` (`#1c71d8`, equivalente a
  `--color-primary-strong`) para botones y texto sobre fondos claros (4,77:1 con blanco);
  `--primary-text` (`#1a5fb4`) para links y navegación activa (5,51:1 sobre
  `--primary-soft`). No usar `--color-primary` (#3584e4) para texto: queda en 3,76:1. Estados con `--color-danger-text`, `--color-warning-text` y
  `--color-success-text`. La paleta de categorías usa tonos GNOME y todos superan 3:1 sobre
  blanco (objetos gráficos).
- **Espaciado/forma**: múltiplos de 4 px; cards 12 px de radio y `--shadow-sm`; controles
  8/6 px; sidebar 248/64. El marco del viewer usa 16 px sólo como presentación, no como
  componente. Los fondos suaves de chips, tracks y skeletons se derivan de los tokens; si se
  implementan, conviene formalizarlos como tokens en `index.css`. No se copian los radios
  14/18 px ni la paleta hardcodeada del mockup de Créditos.
- **Focus**: outline de 2 px `--color-primary` + halo de 4 px; también en filas
  seleccionadas (se combina con la barra interior de categoría).

## Qué se reutiliza del design system actual

- Nombres y valores de tokens de `src/frontend/src/index.css` (superficie, texto, borde,
  acento, estados, charts y paleta GNOME).
- `.card` (radio 12, borde y sombra), patrón de sidebar 248/64 px y grupos de navegación.
- Patrones de `EmptyState` / `PageState` para vacío, error y retry; `Skeleton` con la forma
  del contenido; `FilterChip` para segmentados; `ProgressBar` para las barras; `Money` para
  el formato `$ 1.234,50`; tabla `sr-only` como alternativa accesible.
- Reglas de composición: un `h1` por pantalla, ícono + texto + color para estados, foco
  visible, targets de 44 px en mobile y montos ≥ 14 px.

## Qué NO se copia del mockup de Créditos

- No se copiaron HTML, CSS, datos, nombres de entidades, cards de créditos, simulador,
  proyección ni la lógica de prepago.
- No se usan sus radios de 14/18 px, sus labels de 10 px, su sidebar de 246 px ni su paleta
  hardcodeada. La referencia sirvió para leer jerarquía, espaciado y organización del
  sidebar; el código de este mock es propio y usa los tokens reales.

## ChartCard

Anatomía (visible en `?screen=chart-card`):

1. Título (15 px, una vez).
2. Contexto: período, moneda o filtro (12 px).
3. Acciones: segmentado, tabla y menú, alineados a la derecha.
4. Plot: altura estable; grilla y ejes con `--chart-grid` / `--chart-text`.
5. Leyenda fuera del plot; en listas con labels directos no hay leyenda.
6. Footer: nota, actualización o estado.

Estados: **con datos** (tooltip + leyenda), **loading** (skeleton con la forma del gráfico y
`aria-busy`), **vacío** (título, explicación y acción) y **error** (mensaje y “Reintentar”).
En la implementación real, el tooltip debe abrirse también por foco de teclado y la tabla
`sr-only` (o el detalle) debe ser la fuente accesible de los datos.

## Categorías: A, B y recomendación

| | A · Donut + lista | B · Barras horizontales + detalle |
| --- | --- | --- |
| Lectura | Foto rápida de la participación | Comparación directa por longitud |
| Precisión | Menor en porciones chicas | Alta: la longitud es comparable |
| Etiquetas | Depende de la leyenda/lista | Nombre, monto y % directos |
| Escala | Se degrada con 8+ categorías | Ordenada, escala bien |
| Mobile | Donut + lista ocupan más alto | Filas compactas, detalle debajo |
| Teclado | Segmentos no focusables | Cada fila es un botón con `aria-pressed` |

**Recomendación: B.** En una pantalla de análisis la comparación importa más que la forma;
las barras permiten ver quién gasta más sin traducir colores y sobreviven a nombres largos y
a 390 px. La dona queda en el Dashboard como resumen compacto de participación, donde el
objetivo es la foto del mes y no el detalle. En A, la lista ya da los números exactos, así
que la dona termina siendo decorativa.

**Drill-down propuesto**: la fila seleccionada se marca con fondo suave, barra interior y
check (no sólo color). El panel de detalle muestra monto, movimientos, variación vs mes
anterior, tendencia de 6 meses y top comercios, con CTA “Ver los 28 gastos”. La selección
debe persistir al cambiar de mes/filtro o limpiarse con un anuncio accesible si la categoría
desaparece.

## Verificación observada

Con Playwright/Chromium, 1440 y 390:

- `scrollWidth === viewport` en Dashboard, Categorías A/B, ChartCard y rail: **sin overflow
  horizontal**.
- Un solo `h1` visible por pantalla; cada ChartCard tiene exactamente un `h2` de título.
- **Ningún texto visible < 12 px** en las pantallas capturadas.
- Leyendas fuera del plot: en Dashboard la lista de la dona arranca a la derecha (desktop) o
  debajo (mobile) del SVG; la leyenda de la evolución arranca debajo del plot. En Categorías
  B no hay leyenda porque las barras tienen labels directos.
- Foco visible verificado con teclado: `outline: 2px solid rgb(28, 113, 216)` + halo de 4 px.
- Contraste: texto principal 17,13:1; secundario 6,58:1; terciario 5,28:1; primario sobre
  soft 5,51:1; danger/warning/success ≥ 5,93:1; categorías ≥ 4,50:1 sobre blanco.
- **axe-core** (WCAG 2.0/2.1 A/AA + best practices): **0 violations** en las 5 pantallas a
  1440 y 390 y en el viewer con chrome del documento.
- Estados de ChartCard presentes: con datos, loading, vacío y error.

Capturas:

```text
/tmp/opencode/ui-audit/phase2-mock-dashboard-1440.png
/tmp/opencode/ui-audit/phase2-mock-dashboard-390.png
/tmp/opencode/ui-audit/phase2-mock-dashboard-mobile-viewport-390.png
/tmp/opencode/ui-audit/phase2-mock-dashboard-rail-1440.png
/tmp/opencode/ui-audit/phase2-mock-categories-a-1440.png
/tmp/opencode/ui-audit/phase2-mock-categories-a-390.png
/tmp/opencode/ui-audit/phase2-mock-categories-b-1440.png
/tmp/opencode/ui-audit/phase2-mock-categories-b-390.png
/tmp/opencode/ui-audit/phase2-mock-categories-b-focus-1440.png
/tmp/opencode/ui-audit/phase2-mock-chart-card-1440.png
/tmp/opencode/ui-audit/phase2-mock-chart-card-390.png
/tmp/opencode/ui-audit/phase2-mock-mobile-showcase-1440.png
/tmp/opencode/ui-audit/phase2-mock-viewer-dashboard-1440.png
```

La captura full-page mobile usa `flatten=1` sólo para que la barra fija quede al final de la
imagen; en la app real sigue fija (ver `...-mobile-viewport-390.png`). Los scripts de captura
y auditoría (`phase2-shots.js`, `phase2-audit.js`, `phase2-axe*.js`) viven en
`/tmp/opencode/ui-audit/` y no se versionan.

## Preguntas / decisiones abiertas

1. **Categorías A vs B**: ¿aprobamos B como pantalla principal? ¿A queda como vista
   alternativa o se descarta?
2. **Treemap actual**: ¿se reemplaza por B o se conserva como vista secundaria?
3. **“Sin categoría”**: el mock lo muestra como chip y nota. ¿Lo convertimos en una fila
   accionable de la lista, con CTA a Clasificación? ¿Cómo cuadra con el total categorizado?
4. **KPIs del Dashboard**: confirmar que quedan Deuda tarjetas y Cuotas este mes (no son
   Inversiones/Créditos) y que no sumamos Presupuesto al KPI row.
5. **Persistencia de selección** al cambiar mes/filtro/persona. ¿Se mantiene o se limpia?
6. **Tooltip y touch**: en mobile, ¿tap selecciona/abre detalle en vez de mostrar tooltip?
   ¿El tooltip se abre con foco de teclado? Necesitamos una sola fuente accesible.
7. **Rail**: el mock muestra el estado estático. ¿Mantenemos la expansión por hover/focus
   sobre el contenido del design system actual?
8. **Herramientas**: orden propuesto Asistente → Importar → Guía junto a Avisos. Confirmar.
9. **Colores de categoría**: ¿paleta fija del sistema o color editable por el usuario? Si es
   editable, ¿cómo garantizamos 3:1 y consistencia entre gráficos?
10. **Tema oscuro**: este mock es sólo claro. Validar la misma jerarquía con los tokens
    oscuros antes de implementar.
11. **Formato**: el mock omite centavos por densidad; `Money` real los muestra. Confirmar si
    el Dashboard y Categorías deben mostrarlos.
12. **Implementación**: definir si el ChartCard se construye sobre Recharts (hoy) o una capa
    propia, y si la tabla `sr-only` se genera automáticamente.
