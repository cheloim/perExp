# Fase 2 — Unificación visual de Oikonomia

Mock estático y análisis de la fase 2. **No es código de producción**; todos los datos son
ficticios. La base visual es GNOME HIG/Adwaita, los tokens de
`docs/Design-System.md` / `src/frontend/src/index.css` y la referencia aprobada de
Créditos (issue #706, rama `loans-ui-reference`). Del mockup de Créditos se toma sólo la
jerarquía y el espaciado: no se copiaron HTML, CSS, datos ni funciones.

## Archivos y visor

- `index.html`: viewer y pantallas del prototipo.
- `styles.css`: tokens, componentes y responsive.
- `README.md`: este documento.
- El patrón cross-site está documentado en `docs/Design-System.md`, sección **ChartCard**.
- Capturas de verificación: `/tmp/opencode/ui-audit/phase2-mock-*.png` (no versionadas).

```bash
cd docs/design/phase2
python3 -m http.server 8000
# http://localhost:8000/
```

| URL | Qué muestra |
| --- | --- |
| `?screen=dashboard` | Dashboard aprobado (después de fase 1) |
| `?screen=categories-b` | Categorías B aprobada (barras + detalle) |
| `?screen=budget` | Presupuestos propuesto |
| `?screen=scheduled` | Programados propuesto |
| `?screen=investments` | Inversiones propuesto |
| `?screen=chart-card` | Anatomía, estados y paleta del ChartCard |
| `?screen=audit` | Auditoría de las cinco pantallas restantes |
| `?screen=mobile` | Showcase mobile: 5 pantallas a 390 px |
| `?screen=categories-a` | Alternativa A, referencia histórica |

Parámetros de captura: `&capture=1` (oculta el chrome del documento), `&flatten=1` (en
full-page mobile baja la barra fija al final) y `&rail=1` (sidebar en rail de 64 px).

## Decision log (2026-12-08)

| Decisión | Estado |
| --- | --- |
| **ChartCard único cross-site** | Aprobado. Aplica a cards con plot/leyenda; no a tablas, listas sin gráfico ni KPIs sueltos. Documentado en `docs/Design-System.md`. |
| **Categorías B** (barras horizontales + detalle) | Aprobada. A queda como referencia histórica, sin borrar. |
| **Dashboard** propuesto | Aprobado después de fase 1: sin KPIs de Inversiones/Créditos, título “Dashboard”, cards principales **6/6** y gráficos unificados. El total no se repite dentro de la dona: el KPI ya lo muestra. |
| **KPI / summary unificado** | Aprobado: una sola barra de 4 celdas en Dashboard, Categorías, Presupuesto, Programados e Inversiones. No hay cards KPI separadas en una pantalla y summary bar en otra. |
| **Tema claro/oscuro** | Aprobada la reubicación: botón en el header del sidebar (desktop) y en el header mobile, junto a Notificaciones; sale del UserPanel. El mock es claro; el toggle real sigue en `ThemeContext`. |
| **Escala mobile** | Aprobada y aplicada: headers de página, headers de card y leyendas con los mismos tamaños en todas las pantallas. `h1` 24 px, card 15 px, leyenda 12/14 px. El chip de estado va en línea propia y la barra período/acciones usa 44 px; la acción secundaria/primaria ocupa una fila completa. |
| **Paleta y proporciones** | Aprobado el feedback: paleta GNOME 50 atenuada, Dashboard y todas las filas de dos cards en 6/6. En producción, BudgetPage debe migrar su `h1` de `adw-title-2` (20 px) al mismo header de 24 px mobile que el resto; **pendiente de implementación**. |
| **Sidebar** | Alineado con #711: Reportes vive en **Herramientas**, junto a Aviso/Asistente/Importar/Guía. La primera versión del mock lo tenía en Principal; corregido. |
| **Gastos y Clasificación** | Cambio menor, sin rediseño estructural. No son ChartCards. |

## Tipografía

El mock usa **Adwaita Sans** por default, la fuente de sistema de GNOME 50. El header del
viewer tiene un switch **Adwaita Sans / Inter** para comparar el impacto sin cambiar el
código; también se puede fijar con `?font=inter`.

- **Adwaita Sans**: default del mock. Es la fuente que el sistema GNOME reporta como
  default (`Adwaita Sans 11`).
- **Inter**: se sigue cargando desde Google Fonts y es el fallback cuando Adwaita Sans no
  está instalada; además es la fuente actual de producción.
- **Producción**: sigue en Inter. Migrar a Adwaita Sans es una decisión de producto aparte:
  requiere self-host o un fallback explícito para navegadores que no la tengan y repetir
  las capturas en todas las plataformas.
- Antes el mock declaraba Inter pero no la cargaba; en Linux caía en Cantarell. El switch
  ahora hace explícito qué fuente se está mirando.

### Fuentes comparadas en el mock

El switch del viewer permite comparar seis familias. La muestra mide el texto
“Mensual 2026” a 100 px; el número es sólo una referencia de ancho, no de calidad.

| Fuente | Muestra 100 px | Perfil | A favor | En contra | Veredicto |
| --- | ---: | --- | --- | --- | --- |
| **Inter** | 674 | Sans de UI, x-height alto, neutra | Excelente a 12–14 px, `tnum`, ya cargada en producción, cross-platform | Menos “GNOME”; puede sentirse genérica | **Recomendada para producción** |
| **Source Sans 3** | 570 | Humanista compacta, profesional | Más contenido por fila, clara, buena para tablas densas, OFL | Más compacta: a 12 px se percibe un poco más chica; hay que cargarla/self-hostear | **Mejor alternativa** si se busca densidad y un tono más humanista |
| **Adwaita Sans** | 678 | Humanista, GNOME 50 | Cohesión total con GNOME/Adwaita, buena en español | Necesita self-host/fallback; algo más ancha; no es universal | **Recomendada sólo si el producto será GNOME-first** |
| **Cantarell** | 624 | Humanista, GNOME clásico | Cálida, reconocible, disponible en el sistema | Menos precisa en tablas y números pequeños; menos pesos; no es una mejora para datos densos | **No la elegiría para este sitio** |
| **Public Sans** | 664 | Humanista/neutra, institucional | Muy clara y sobria, `tnum`, buen x-height, licencia OFL, look profesional fuera de GNOME | Menos compacta que Source Sans 3; requiere cargarla | **Mejor opción adicional fuera de GNOME**; si querés algo más neutro que Source Sans 3 |
| **IBM Plex Sans** | 643 | Técnica/corporativa | Personalidad propia, buena en datos, `tnum`, OFL | Más “tech/corporativa”; menos neutra para un producto personal | **Alternativa si buscás una identidad más técnica** |

- Las cuatro mantienen **dígitos tabulares**: `1.111` y `8.888` miden lo mismo con
  `font-variant-numeric: tabular-nums`; `1.234,56` y `8.765,43` también.
- Las cuatro cubren español, acentos y signos de moneda; la diferencia es óptica, no de
  cobertura.
- **Recomendación**: mantener **Inter** en producción si priorizamos cero migración y
  legibilidad densa. Si querés salir del look GNOME con un cambio visible, **Source Sans 3**
  y **Public Sans** son las dos finalistas: Source Sans 3 es más compacta/humanista;
  Public Sans es más neutra y con mayor x-height. **IBM Plex Sans** es la opción con más
  personalidad técnica. **Adwaita Sans** queda GNOME-first; **Cantarell** no la recomiendo
  para tablas.

## Escala única (desktop / mobile)

Se aplica desde `styles.css` con las variables `--type-*`; ninguna pantalla sobreescribe
un título o una leyenda por su cuenta.

| Rol | Desktop | Mobile | Variable |
| --- | --- | --- | --- |
| Título de página (`h1`) | 28 px | 24 px | `--type-page-title` |
| Subtítulo de página | 13 px | 12 px | `--type-page-subtitle` |
| Título de card (`h2`) | 15 px | 15 px | `--type-card-title` |
| Subtítulo de card | 12 px | 12 px | `--type-card-subtitle` |
| Leyenda: etiqueta | 12 px | 12 px | `--type-legend` |
| Leyenda: monto | 14 px | 14 px | `--type-legend-value` |
| Cuerpo / fila | 14 px | 14 px | `--type-body` |

- Los headers de card no cambian entre desktop y mobile: 15 px siempre.
- Las leyendas usan 12 px para etiquetas y 14 px para montos; los ticks de eje son metadata
  de 12 px.
- Targets táctiles mobile: 44 px en botones, icon buttons, chips de filtro, filas
  seleccionables y navegación.
- El detalle de una categoría puede usar un título de 18 px; es un drill-down, no un header
  de card.
- **Producción**: `BudgetPage` debe abandonar `adw-title-2` (20 px) y usar el mismo page
  header que Dashboard/Categorías (`text-2xl`, 24 px mobile). No se crea una escala por
  pantalla.
- **Layout 6/6**: todas las filas de dos cards del mock (Dashboard, Presupuestos,
  Programados, Inversiones) usan 6/6. No se justifica 7/5: el contenido entra y la simetría
  evita la sensación de desbalance.

## Paleta final (GNOME 50 atenuada)

La paleta anterior se sentía saturada. La versión final baja la saturación de categorías y
series, mantiene el azul AA para botones/texto y deja los estados semánticos separados de
la paleta de datos.

| Uso | Hex | Contraste sobre blanco |
| --- | --- | --- |
| Acento / botones / links | `#1c71d8` / texto `#1a5fb4` | 4,77:1 / 6,29:1 |
| Vivienda | `#4f7fb5` | 4,17:1 |
| Supermercado | `#4f8a6b` | 4,05:1 |
| Transporte | `#b86b45` | 4,02:1 |
| Ocio | `#8a6498` | 4,82:1 |
| Servicios | `#6f757c` | 4,65:1 |
| Salud | `#a9555a` | 5,08:1 |
| Educación | `#a17c3f` | 3,84:1 |
| Otros / neutral de presupuesto | `#8a8883` | 3,54:1 |
| Serie azul | `#3584e4` / actual `#1c71d8` | 3,77:1 / 4,77:1 |
| Success / warning / danger (relleno) | `#2f8f5f` / `#b07d00` / `#c01c28` | 4,03:1 / 3,63:1 / 6,11:1 |

- Los textos de estado siguen con `--color-*-text` (≥ 5,49:1). Los objetos gráficos usan la
  variante sin sufijo y todos superan 3:1.
- Fondos `#f7f6f4` / `#ffffff`, hover `#f4f2ef`, track `#e4e1dd`; bordes y sombras bajaron
  de opacidad. No se volvió todo gris: las categorías conservan identidad y los estados
  siguen visibles.
- La paleta se aplica en `styles.css` (`--cat-*`, `--chart-*`) y se muestra con hex y
  contraste en `?screen=chart-card`.

## ChartCard (resumen operativo)

La especificación completa está en `docs/Design-System.md` § ChartCard. En corto:

- **Anatomía**: título único (15 px), contexto (12 px), acciones, plot de altura estable,
  leyenda fuera del plot, footer con nota/estado.
- **Estados**: con datos, loading, vacío, error y error con datos previos. El header no se
  mueve; la tabla `sr-only` conserva los mismos datos.
- **Accesibilidad**: `aria-labelledby`, tabla `sr-only`, tooltip por hover **y foco**, foco
  visible, colores con etiqueta/ícono, targets de 44 px en mobile.
- **Sin total duplicado**: si un KPI, summary o header ya muestra el total, la dona no lo
  repite en el centro. El centro de una dona sólo se usa para un dato que no esté en otra
  parte de la pantalla.
- **KPI/summary único**: la barra de 4 celdas es el único patrón de KPIs. En mobile se
  apila 2×2; no se mezcla con cards KPI separadas.
- **Tema**: el control claro/oscuro vive en el header del sidebar (desktop) y en el header
  mobile, a un clic. No se duplica dentro de `UserPanel`.
- **No aplica** a tablas/listas sin plot, KPIs sueltos, formularios, modales ni paneles
  laterales. Una barra de progreso o un sparkline decorativo no convierten una card en
  ChartCard.
- **Implementación pendiente**: el mock es la referencia; no se tocó producción.

## Análisis de las cinco pantallas

Resumen (detalle y citas debajo):

| Pantalla | Qué se conserva | Qué duele hoy | Patrón | Cambio |
| --- | --- | --- | --- | --- |
| **Presupuestos** | Grupos 50/30/20, categorías, eventos, paneles laterales | h1 de 20 px; 3 KPIs repiten el mismo sparkline; no hay ChartCard comparativo | ChartCard + summary + listas | **Moderado** |
| **Programados** | Lista unificada, filtros, filas 44 px, modal | KPIs con semántica de color mezclada; barras + línea redundantes sin leyenda | 2 ChartCards + lista | **Moderado** |
| **Gastos** | Filtros, tabla adaptativa, bulk actions, estados | h1 24 vs escala 28; botón “CSV”; nav de período inline | Tabla, **sin ChartCard** | **Menor** |
| **Inversiones** | Tabla, filtros, detalle, composición, P&L | Título uppercase de 12 px; `TYPE_COLORS` hardcodeados; tabla con scroll horizontal en 390 | ChartCard + tabla responsive | **Moderado** |
| **Clasificación** | Secciones, búsqueda, edición inline, `TagChip` | h2 de 16 px en color secundario; 3 botones primary “+ Nueva” | Cards + chips, **sin ChartCard** | **Menor** |

No hay una pantalla “sin cambios”: Gastos y Clasificación sólo alinean escala, jerarquía y
rótulos; no se rediseñan. Ninguna propuesta inventa datos, acciones ni navegación.

### Presupuestos

- **Se conserva**: grupos Necesidades/Gustos/Ahorro, `CategoryGroupSection`, `EventCard`,
  paneles laterales de categoría/evento y `budgetStatusForPct()` con ícono + texto + color.
- **Duele hoy**: el `h1` usa `adw-title-2` (20 px) mientras el resto usa 24 px
  (`BudgetPage.tsx:2068`). Los tres KPIs repiten el mismo `TrendSpark` decorativo sin ejes
  ni contexto (`BudgetPage.tsx:31, 2107`). No hay una card que compare presupuesto contra
  gasto.
- **Propuesta**: escala 28/24; barra de resumen con presupuestado, gastado, disponible y
  ritmo; ChartCard “Presupuesto vs gasto” por grupo, con dos series (presupuestado/gastado),
  estados Alerta/Excedido/Bien y progreso. Las listas y eventos quedan.
- **Mock**: `?screen=budget`.

### Programados

- **Se conserva**: lista unificada de próximos pagos, filtros, filas de 44 px, `PageState`
  y modal de gestión.
- **Duele hoy**: los KPIs mezclan un conteo con color success y montos debajo
  (`InstallmentsPage.tsx:326`). “Tendencia mensual” combina barras y una línea con los
  mismos datos y sin leyenda (`InstallmentsPage.tsx:361`). “Por categoría” no tiene
  contexto ni escala compartida (`InstallmentsPage.tsx:408`). La lista y sus filtros sí
  funcionan (`InstallmentsPage.tsx:437`).
- **Propuesta**: barra de resumen con este mes, pendiente, recurrentes y próximo pago;
  ChartCard de carga mensual con mes actual destacado y leyenda; ChartCard de composición
  por categoría con labels directos. La lista no cambia.
- **Mock**: `?screen=scheduled`.

### Gastos

- **Se conserva**: búsqueda, filtros, chips, tabla con columnas prioritarias en mobile,
  bulk actions, undo y estados vacío/error/loading (`ExpensesPage.tsx:828-1050, 1509`).
- **Duele hoy**: el `h1` es 24 px y el período va inline; la escala propuesta es 28/24 con
  subtítulo. El botón de exportación dice “CSV” (`ExpensesPage.tsx:833`) y el título
  “Resumen” es de 14 px. No hay ningún plot: **no corresponde ChartCard**.
- **Propuesta (menor)**: alinear header/subtítulo y período, cambiar el rótulo a “Exportar
  CSV”. No se toca la tabla, los filtros ni las acciones masivas.
- **Visual**: nota y mini preview en `?screen=audit`; no hay pantalla nueva.

### Inversiones

- **Se conserva**: tabla de posiciones, filtros por broker/tipo/persona, modal de detalle y
  la composición/P&L actuales (`InvestmentsPage.tsx:998, 1134, 1341, 1430`).
- **Duele hoy**: la composición usa un título uppercase de 12 px en vez de card header;
  `TYPE_COLORS` usa hex de Tailwind fuera de los tokens (`InvestmentsPage.tsx:48`); la
  tabla de 7 columnas scrollea horizontal en 390 px. No existe una serie histórica de
  cartera en el código actual, así que **no se inventa una evolución**.
- **Propuesta**: barra de resumen (valor, P&L, USD, brokers); ChartCard de composición con
  la paleta validada; card de broker con concentración; tabla responsive que oculta
  tipo/broker/precio/acciones en mobile y muestra un meta debajo del activo. La evolución
  queda para cuando haya datos.
- **Mock**: `?screen=investments`.

### Clasificación

- **Se conserva**: tres secciones (Categorías, Cuentas, Etiquetas), búsqueda global, edición
  inline, `TagChip`, modales y la densidad de chips (`ClasificacionPage.tsx:493-650`).
- **Duele hoy**: los `h2` de sección usan 16 px y color secundario
  (`ClasificacionPage.tsx:514, 583, 622`), distinto del resto de las cards; cada sección
  repite un botón primary “+ Nueva” con el mismo peso.
- **Propuesta (menor)**: card header de 15 px en color primario, contador como chip de
  12 px y acciones consistentes. Se mantienen secciones, chips y edición inline. **No se
  convierte en dashboard.**
- **Visual**: nota y preview de chips en `?screen=audit`.

## Qué se reutiliza / qué no se copia

Se reutilizan nombres y valores de tokens de `index.css`, `.card` (radio 12, borde y sombra),
sidebar 248/64, `EmptyState`/`PageState`, `Skeleton`, `FilterChip`, `ProgressBar`, `Money`,
la tabla `sr-only` y las reglas de foco/contraste. La escala `--type-*` y la paleta
atenuada (`--cat-*`, `--chart-*`) son las capas nuevas; están documentadas para
implementarse como tokens.

Del mockup de Créditos **no** se copiaron HTML, CSS, datos, entidades, cards, simulador,
proyección ni prepago. No se usan sus radios 14/18, labels de 10 px, sidebar 246 px ni
paleta hardcodeada. La referencia sirvió sólo para jerarquía, espaciado y organización.

## Verificación observada

Playwright/Chromium, desktop 1440 y mobile 390:

- `scrollWidth === viewport` en Dashboard, Categorías A/B, Presupuestos, Programados,
  Inversiones, ChartCard y Auditoría.
- Un solo `h1` visible por pantalla; cada card tiene un único `h2` de título.
- Sin texto visible por debajo de 12 px; montos de lectura a 14 px o más.
- Escala mobile verificada en todas las pantallas del mock: `h1` 24, card title 15,
  leyenda 12/14. Gastos y Clasificación comparten la regla y se auditan en la sección
  “Auditoría mobile · escala única”.
- Targets de 44 px en botones, icon buttons, chips de filtro y filas.
- Leyendas fuera del plot; tooltip por hover/foco; estados con datos/loading/vacío/error.
- **axe-core**: 0 violations en las pantallas de app a 1440/390, en el viewer y en la
  auditoría.
- Contraste: principal 17,13:1; secundario 6,58:1; terciario 5,28:1; primario sobre soft
  5,51:1; textos de estado ≥ 5,49:1; categorías ≥ 3,54:1 y series azules ≥ 3,77:1 sobre
  blanco (objetos gráficos). La paleta final está en la sección anterior y en
  `?screen=chart-card`.

Capturas (se regeneran, no se versionan):

```text
/tmp/opencode/ui-audit/phase2-mock-dashboard-1440.png
/tmp/opencode/ui-audit/phase2-mock-dashboard-390.png
/tmp/opencode/ui-audit/phase2-mock-dashboard-mobile-viewport-390.png
/tmp/opencode/ui-audit/phase2-mock-mobile-header-dashboard-390.png
/tmp/opencode/ui-audit/phase2-mock-mobile-header-categories-390.png
/tmp/opencode/ui-audit/phase2-mock-mobile-header-budget-390.png
/tmp/opencode/ui-audit/phase2-mock-mobile-headers-390.png
/tmp/opencode/ui-audit/phase2-mock-dashboard-rail-1440.png
/tmp/opencode/ui-audit/phase2-mock-categories-a-1440.png
/tmp/opencode/ui-audit/phase2-mock-categories-a-390.png
/tmp/opencode/ui-audit/phase2-mock-categories-b-1440.png
/tmp/opencode/ui-audit/phase2-mock-categories-b-390.png
/tmp/opencode/ui-audit/phase2-mock-categories-b-focus-1440.png
/tmp/opencode/ui-audit/phase2-mock-budget-1440.png
/tmp/opencode/ui-audit/phase2-mock-budget-390.png
/tmp/opencode/ui-audit/phase2-mock-scheduled-1440.png
/tmp/opencode/ui-audit/phase2-mock-scheduled-390.png
/tmp/opencode/ui-audit/phase2-mock-investments-1440.png
/tmp/opencode/ui-audit/phase2-mock-investments-390.png
/tmp/opencode/ui-audit/phase2-mock-chart-card-1440.png
/tmp/opencode/ui-audit/phase2-mock-chart-card-390.png
/tmp/opencode/ui-audit/phase2-mock-audit-1440.png
/tmp/opencode/ui-audit/phase2-mock-audit-390.png
/tmp/opencode/ui-audit/phase2-mock-mobile-showcase-1440.png
/tmp/opencode/ui-audit/phase2-mock-viewer-dashboard-1440.png
```

La captura full-page mobile usa `flatten=1` sólo para que la barra fija quede al final de
la imagen; en la app real sigue fija (ver `...-mobile-viewport-390.png`). Los scripts de
captura y auditoría (`phase2-shots*.js`, `phase2-audit.js`, `phase2-axe*.js`) viven en
`/tmp/opencode/ui-audit/` y no se versionan.

## Preguntas / decisiones abiertas

1. **“Sin categoría”**: el mock lo muestra como chip y nota. ¿Se convierte en fila
   accionable de Categorías, con CTA a Clasificación?
2. **Presupuestos**: confirmar los 4 bloques del summary y si el ChartCard compara por
   grupo 50/30/20 o por categoría. El mock usa grupos.
3. **Programados**: confirmar que la carga mensual es una sola serie y que la línea
   redundante se elimina.
4. **Inversiones**: definir si habrá serie histórica de cartera; hasta entonces no hay
   ChartCard de evolución. Confirmar la tabla responsive propuesta.
5. **Gastos y Clasificación**: validar que el cambio menor (escala, rótulos, jerarquía de
   headers) alcanza y que no se toca la estructura.
6. **Tooltip y touch**: tap para seleccionar/abrir detalle; tooltip accesible por foco.
7. **Paleta de categorías/tipos**: fija o editable; si es editable, garantizar 3:1 y
   consistencia entre gráficos.
8. **Tema oscuro y centavos**: el mock es claro y omite centavos por densidad; validar
   antes de implementar.
9. **Implementación del ChartCard**: wrapper propio vs adaptación de Recharts; tests de
   accesibilidad y tabla `sr-only` automática.
10. **Orden de migración**: Dashboard/Categorías ya aprobados; luego Presupuestos y
    Programados, que concentran los gráficos ad-hoc. Inversiones puede ir después de la
    tabla responsive.
