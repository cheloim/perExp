# Design System

La app usa una estética inspirada en GNOME/Adwaita. Los tokens viven en
`src/frontend/src/index.css`; este documento explica **cuándo usar qué**, qué estados
tiene cada primitiva y qué deuda queda.

## Principio

Un solo lenguaje visual para toda la app. Si una pantalla necesita un color, un tamaño o un
espaciado nuevo, se agrega como token y se documenta acá. No se inventa en el componente.

## Tokens

Todos están definidos en `:root` (`index.css:91`) y se adaptan con `prefers-color-scheme`.

| Grupo        | Prefijo                                                                   | Uso                                   |
| ------------ | ------------------------------------------------------------------------- | ------------------------------------- |
| Superficie   | `--bg`, `--surface`, `--surface-2`, `--color-base`, `--color-surface`     | Fondos por nivel                      |
| Texto        | `--text-primary`, `--text-secondary`, `--text-tertiary`                   | Jerarquía de lectura                  |
| Bordes       | `--border`, `--border-strong`, `--border-color`                           | Separadores y contenedores            |
| Acento       | `--accent`, `--accent-hover`, `--color-primary`, `--color-primary-strong` | Acciones primarias y foco             |
| Estado       | `--color-success`, `--color-warning`, `--color-danger`, `--color-error`   | Puntos, barras e íconos (nunca texto) |
| Estado texto | `--color-success-text`, `--color-warning-text`, `--color-danger-text`     | Texto sobre cualquier superficie      |
| Paleta       | `--gnome-{red,green,yellow,blue,purple,orange}-1..7`                      | Solo para gráficos y categorías       |
| Modal        | `--dialog-backdrop`, `--dialog-backdrop-blur`                             | Fondo y blur de los diálogos          |

### Regla de contraste

El texto debe cumplir **WCAG 2.2 AA**:

- Texto normal: **≥ 4,5:1**
- Texto grande (≥ 24 px, o ≥ 18,66 px bold): **≥ 3:1**
- Componentes de UI y foco: **≥ 3:1**

Los estados semánticos usan la variante `*-text` para texto y la variante sin sufijo para
puntos, barras e íconos:

```tsx
<span className="text-[var(--color-danger-text)]">Excedido</span>
<span style={{ backgroundColor: "var(--color-danger)" }} aria-hidden="true" />
```

`src/frontend/src/utils/contrast.test.ts` verifica cada token de texto contra
`--color-surface`, `--color-base`, `--color-base-container` y `--color-sidebar`, en tema
claro y oscuro. Si un token nuevo no pasa 4,5:1, el test falla.

> `--color-success`, `--color-warning` y `--color-danger` **no** son seguros como texto:
> usalos solo como relleno o ícono, siempre acompañados de texto. El texto va con
> `--color-*-text`.

### Tipografía

La app usa **Source Sans 3** desde Google Fonts, con **Inter** como fallback
(`--font-family`). Es una humanista compacta, elegida para priorizar claridad y densidad
en tablas/labels sin volver al look GNOME.

| Rol                        | Tamaño mínimo | Clase                        |
| -------------------------- | ------------- | ---------------------------- |
| Monto principal / KPI      | 18 px         | `text-lg` o mayor            |
| Monto en tabla o lista     | 14 px         | `text-sm`, `Money size="md"` |
| Dato financiero y metadata | 12 px         | `text-xs`, `adw-caption`     |
| Etiqueta de sección        | 12 px         | `text-xs uppercase`          |

Nunca por debajo de **12 px** en un dato que el usuario tenga que leer, y nunca por debajo
de **14 px** en un monto. Los ticks de un eje de gráfico son metadata y pueden ir a 12 px;
los montos de filas, leyendas, tablas y KPI van a 14 px o más. `adw-dim-label` aplica
opacidad parcial: queda prohibido por debajo de 14 px y no se usa en montos ni estados.

La app y el mock usan **Source Sans 3** desde Google Fonts (`--font-family`), con
**Inter** como fallback. El mock permite comparar además **Adwaita Sans** (GNOME 50),
**Cantarell**, **Public Sans** e **IBM Plex Sans**. Source Sans 3 es la elección de
producto: compacta, clara y fuera del look GNOME. Public Sans es la alternativa más
neutra; IBM Plex Sans la más técnica. Adwaita Sans requiere self-host/fallback y una
decisión GNOME-first; Cantarell no es ideal para tablas densas.

El gate `config/scripts/validate_css_classes.py` cuenta `text-[<12px]` y
`adw-dim-label` chico por archivo. Las pantallas núcleo (`Dashboard`, `ExpensesPage`,
`BudgetPage`, `AdminPage`) están en cero; el resto queda en
`config/css_class_baseline.json` y esa lista **solo achica**.

### Escala de pantallas y cards (fase 2)

La fase 2 fija una escala única para que el mismo rol se vea igual en todas las
pantallas. No se sobreescribe por página ni por breakpoint salvo los dos valores mobile
indicados.

| Rol                          | Desktop | Mobile | Token / clase                         |
| ---------------------------- | ------- | ------ | ------------------------------------- |
| Título de página (`h1`)      | 28 px   | 24 px  | `--type-page-title`                   |
| Subtítulo de página          | 13 px   | 12 px  | `--type-page-subtitle`                |
| Título de card (`h2`)        | 15 px   | 15 px  | `--type-card-title`                   |
| Subtítulo de card            | 12 px   | 12 px  | `--type-card-subtitle`                |
| Leyenda: etiqueta            | 12 px   | 12 px  | `--type-legend`                       |
| Leyenda: monto               | 14 px   | 14 px  | `--type-legend-value`                 |
| Cuerpo / fila                | 14 px   | 14 px  | `--type-body`                         |
| Monto principal / KPI        | ≥ 18 px | ≥ 18 px | `text-lg` o mayor                    |

- El título de una card y su subtítulo no cambian de tamaño entre desktop y mobile.
- Un **detalle** (panel lateral, drill-down) puede usar un título de 18 px; no es el
  header de una card y no compite con la escala anterior.
- Hoy la app tiene deuda: `BudgetPage` usa `adw-title-2` (20 px) para el `h1`, el
  Dashboard usa títulos de card de 14 px y Categorías de 16 px. La implementación debe
  converger a esta tabla, no agregar una escala nueva por pantalla.
- **Recomendación de producción**: reemplazar en `BudgetPage` el `adw-title-2` de 20 px
  por el mismo page header que Dashboard/Categorías (`text-2xl`, 24 px mobile), y unificar
  los títulos de card en 15 px. No crear una variante mobile por pantalla.
- El mock de fase 2 aplica esta escala en
  `docs/design/phase2/styles.css` (`--type-*`) y la verifica a 1440 y 390. Todas las filas
  de dos cards usan 6/6; no se usa 7/5 en el mock.

### Resumen de KPIs (cross-site)

Todas las pantallas con indicadores usan la misma **summary bar** de cuatro celdas, no
cards KPI separadas. Desktop: cuatro columnas; mobile: 2×2. La etiqueta va en 12 px
uppercase, el valor en 20 px desktop / 17 px mobile y la metadata en 12 px. Las celdas
pueden ser enlaces, pero conservan la misma superficie y separadores. No se repite el
mismo total en otro componente de la misma pantalla.

### Tema claro/oscuro

El control vive en el **header del sidebar** (desktop), junto al pin, y en el **header
mobile**, junto a Notificaciones. Es un botón de un clic, con ícono sol/luna y
`aria-label`/`title`; no se esconde dentro de `UserPanel` ni se duplica en cada pantalla.
El mock lo muestra en su ubicación propuesta; la implementación de producción debe
mantener `ThemeContext` como única fuente de estado.

### Estados de presupuesto

Los cuatro cortes se distinguen **sin color**: cada uno tiene etiqueta, ícono y color.
`budgetStatusForPct()` en `BudgetPage.tsx` es la única fuente de verdad.

| Rango   | Etiqueta | Ícono       | Color de texto         |
| ------- | -------- | ----------- | ---------------------- |
| ≥ 100 % | Excedido | `warning`   | `--color-danger-text`  |
| ≥ 90 %  | Alerta   | `bell`      | `--color-warning-text` |
| ≥ 80 %  | Cuidado  | `eye`       | `--color-warning-text` |
| ≥ 60 %  | Normal   | `chart-bar` | `--color-warning-text` |
| < 60 %  | Bien     | `check`     | `--color-success-text` |

`BudgetStatusBadge` renderiza siempre ícono + texto. La tabla “Todo lo presupuestado”
usa la misma idea con `budgetStatusFromBackend()` y un texto para lectores de pantalla.

## Layout y navegación

### Sidebar pineable

La navegación principal vive en `Sidebar.tsx`. Es un sidebar de escritorio con dos
estados y un comportamiento adaptativo; el móvil no usa drawer, usa la barra inferior.

| Estado           | Ancho  | Comportamiento                                                            |
| ---------------- | ------ | ------------------------------------------------------------------------- |
| Fijado (default) | 248 px | Las labels y los grupos quedan visibles; el contenido cede el ancho.      |
| Rail             | 64 px  | Sólo íconos; al hover/focus se expande a 248 px por encima del contenido. |

- El estado se persiste en `localStorage` (`oikonomia:sidebar-pinned`, `"1"`/`"0"`).
- `MainLayout` setea `--app-sidebar-width` (`15.5rem` fijado / `4rem` rail) y lo usa
  para el padding del contenido y para el offset del panel de Notificaciones.
- El botón de pin tiene `aria-pressed` y label “Fijar menú”/“Desfijar menú”.
- Los grupos son **Principal**, **Avisos** y **Herramientas**, en ese orden. La label de
  grupo es `text-xs uppercase`, nunca menor a 12 px. Herramientas queda dentro del
  scroll de navegación, junto a Avisos; no en el footer.
- **Herramientas** contiene Reportes, Asistente, Importar y Guía. Reportes es una página
  propia (`/reports`), no una pestaña del panel de cuenta; Asistente abre el drawer desde
  el sidebar y reemplaza al FAB de IA en escritorio. En móvil el acceso al asistente
  sigue en el speed dial.
- El tema claro usa `--color-sidebar: #ffffff`, el mismo blanco del mockup, con el
  contenido sobre `--color-base`.
- Cada fila mide 40 px mínimos, usa `text-sm`, ícono de 20 px y gap de 12 px. El estado
  activo combina fondo primary suave + texto primary fuerte + `font-semibold`; no usa
  sólo una barra lateral.
- Las filas del rail conservan `title`/`aria-label`; la campana mantiene el badge de no
  leídos y abre el panel sin navegar.
- El footer muestra sólo la cuenta (avatar + nombre + “Mi cuenta”) y abre `UserPanel`.

En móvil (`<md`) no hay sidebar: `MobileHeader` + `MobileNav` mantienen la navegación
compacta. Los ítems de la barra inferior tienen 44 px mínimos, labels de 12 px y el
mismo estado activo suave; el menú “Más” conserva filas de 44 px.

> Referencia visual: issue #706 (`loans-ui-reference`). Se toma el espaciado, tamaño de
> opciones, distribución y organización del sidebar; no se copian datos, funciones ni
> el CSS del mockup. La lista de créditos es una feature de #707, no un patrón de
> navegación.

### Reglas de composición para navegación

1. El sidebar es la única navegación global; una lista de entidades no es un segundo
   sidebar.
2. El estado fijado es el default en escritorio; el rail es una preferencia del usuario.
3. El contenido nunca queda debajo del sidebar fijado: el layout cede el ancho.
4. El panel de Notificaciones se ancla al borde derecho del sidebar (variable), no a un
   valor fijo.

## ChartCard (cross-site)

**Patrón aprobado en fase 2. La implementación en producción está pendiente.** Mock de
referencia: [ChartCard y estados](design/phase2/index.html?screen=chart-card) ·
[Dashboard](design/phase2/index.html?screen=dashboard) ·
[Categorías B](design/phase2/index.html?screen=categories-b) ·
[Presupuestos](design/phase2/index.html?screen=budget) ·
[Programados](design/phase2/index.html?screen=scheduled) ·
[Inversiones](design/phase2/index.html?screen=investments) ·
[Auditoría por sitio](design/phase2/index.html?screen=audit).

### Alcance

Un **ChartCard** es la card con un plot o una leyenda. Se usa en Dashboard, Categorías,
Presupuestos, Programados, Inversiones y en cualquier pantalla futura que agregue un
gráfico. El mismo header, la misma altura de plot y los mismos estados aplican en todas.

**No es un ChartCard:**

- una tabla o una lista sin plot (Gastos, Clasificación, próximos pagos);
- un KPI suelto o un número grande (valor de cartera, total gastado);
- un formulario, modal o panel lateral;
- una card con sólo una barra de progreso o un sparkline decorativo (por ejemplo los
  `TrendSpark` de los KPIs de Presupuesto); esos elementos pueden existir, pero no se
  presentan como ChartCard;
- una card cuya visualización no tiene datos accesibles equivalentes.

### Anatomía

| Parte            | Regla                                                                                                            |
| ---------------- | ---------------------------------------------------------------------------------------------------------------- |
| Título           | 15 px, semibold, **una sola vez**. Es el `h2` de la card y tiene `id` para `aria-labelledby`.                    |
| Contexto         | Período, moneda o filtro en 12 px. Va debajo del título; nunca dentro del plot.                                  |
| Acciones         | Segmentado, “Ver tabla”, menú y links alineados a la derecha. En mobile se permite que envuelvan.                |
| Plot             | 180–220 px de alto en desktop y 160–180 px en mobile. Grilla/ejes con `--chart-grid` y `--chart-text`.           |
| Leyenda          | Fuera del área de dibujo: debajo o al costado. Nunca superpuesta al plot. Si hay labels directos, no hace falta. |
| Footer           | Nota, actualización o resumen de estado. No repite el título ni los valores de la leyenda.                       |
| Tabla accesible  | `table.sr-only` (o el detalle equivalente) con los mismos datos que el plot.                                     |

- **Título único:** el gráfico no repite el título en el centro del plot, en un `<h3>`
  interno ni en la leyenda. El eje y las etiquetas son datos, no títulos.
- **Sin total duplicado:** si un KPI, summary o header ya muestra el total, la dona no lo
  repite en el centro. El centro de una dona sólo se usa para un dato que no esté en otra
  parte de la pantalla.
- **Altura estable:** loading, empty y error conservan la altura del body; el header no
  salta ni cambia de tamaño entre estados.
- **Leyenda fuera:** en una dona, la lista va al costado (desktop) o debajo (mobile);
  en barras, el footer o los labels directos. Nunca arriba del SVG.
- **Acciones reales:** no se agregan botones de adorno. Si una pantalla no tiene una
  acción de tabla/export/menú, el ChartCard va sin acciones.

### Estados

| Estado            | Qué muestra                                                                 | Accesibilidad                                      |
| ----------------- | --------------------------------------------------------------------------- | -------------------------------------------------- |
| Con datos         | Plot + leyenda/labels + footer.                                             | `aria-labelledby`, tabla `sr-only`, tooltip.        |
| Loading           | Skeleton con la forma del plot y del header; no cambia la altura.           | `aria-busy="true"` y texto “Cargando…”.             |
| Vacío             | Ícono, título corto, explicación y una acción concreta (cambiar período).   | `role="status"`, acción focusable.                  |
| Error             | Mensaje, “Reintentar” y nota de datos no modificados.                       | `role="alert"`, retry focusable.                    |
| Error con datos   | Banner de error parcial arriba; se conservan los últimos datos.             | `QueryErrorBanner` / retry, sin borrar el contenido.|
| Sin datos del plot| Ejes/leyenda no se renderizan; se muestra el vacío, no un gráfico en cero.   | Mismo vacío accesible.                              |

### Accesibilidad y tooltip

- El `h2` de la card tiene `id` y la card usa `aria-labelledby`.
- El plot puede ser `role="img"` con un `aria-label` de resumen **si** los datos también
  están en la tabla `sr-only` o en labels visibles. Si el plot contiene texto
  interactivo, usar `role="group"` y mantener el texto accesible.
- La tabla `sr-only` es la fuente de verdad para lectores de pantalla; se actualiza con
  el mismo filtro/período que el plot.
- **Tooltip:** se abre con hover y con foco de teclado; nunca es la única forma de leer
  un valor. En touch, el tap debe seleccionar/abrir el detalle o la tabla, no depender
  de hover. El tooltip visible no lleva información que no esté en la tabla o en el
  detalle.
- Colores: las categorías usan la paleta GNOME 50 atenuada de la tabla siguiente; el
  color nunca es la única señal (nombre, monto, ícono o patrón). Los estados usan
  `--color-*-text` para texto.
- Foco visible en todas las acciones y filas interactivas; targets de 44 px en mobile.
- Contraste: texto normal ≥ 4,5:1; componentes y objetos gráficos ≥ 3:1.

### Paleta de gráficos (fase 2)

Paleta GNOME 50 atenuada, aprobada con el mock. El acento AA (`--color-primary`
`#1c71d8`, `--color-primary-strong` `#1a5fb4`) y `--chart-neutral` ya están en
`index.css`; la paleta categórica completa sigue pendiente de migración. Los textos
siguen usando `--color-*-text`; estos colores son para barras, dots y pastillas.

| Uso | Hex | Contraste sobre blanco |
| --- | --- | --- |
| Acento / botones / links | `#1c71d8` / `#1a5fb4` | 4,77:1 / 6,29:1 |
| Vivienda | `#4f7fb5` | 4,17:1 |
| Supermercado | `#4f8a6b` | 4,05:1 |
| Transporte | `#b86b45` | 4,02:1 |
| Ocio | `#8a6498` | 4,82:1 |
| Servicios | `#6f757c` | 4,65:1 |
| Salud | `#a9555a` | 5,08:1 |
| Educación | `#a17c3f` | 3,84:1 |
| Otros / neutral | `#8a8883` | 3,54:1 |
| Serie azul / actual | `#3584e4` / `#1c71d8` | 3,77:1 / 4,77:1 |
| Success / warning / danger (relleno) | `#2f8f5f` / `#b07d00` / `#c01c28` | 4,03:1 / 3,63:1 / 6,11:1 |

- Superficies `#f7f6f4` / `#ffffff`, hover `#f4f2ef`, track `#e4e1dd`; bordes y sombras
  más suaves. No se vuelve todo gris: cada categoría conserva identidad y los estados
  siguen visibles.
- Si se editan colores por categoría, la UI debe recalcular el contraste y mantener ≥ 3:1
  para objetos gráficos; el texto sigue en `--color-*-text`.

### Responsive

| Elemento              | Desktop                                   | Mobile                                                     |
| --------------------- | ----------------------------------------- | ---------------------------------------------------------- |
| Grilla                | 6/6 en todas las filas de dos cards | Una columna                                                |
| Header de card        | Título + contexto a la izquierda; acciones a la derecha | Puede envolver; acciones en una fila propia si no entran |
| Header mobile         | —                                         | Chip de estado en línea propia; barra período/acciones de 44 px y acción principal/secundaria en fila completa |
| Plot                  | 180–220 px                                | 160–180 px                                                 |
| Leyenda               | Al costado o footer                       | Debajo del plot, ancho completo                            |
| Acciones              | 32–40 px                                  | 44 px mínimos                                              |
| Texto del plot/ejes   | 12 px                                     | 12 px                                                      |
| Montos de la leyenda  | 14 px                                     | 14 px                                                      |
| Scroll horizontal     | No                                        | No; la tabla accesible no reemplaza el layout              |

- La página conserva `h1` 28/24 y subtítulo 13/12. La card conserva título 15 y subtítulo
  12 en ambos breakpoints.
- En mobile, las cards van una debajo de otra y la leyenda no se superpone al plot. Si
  una tabla de la card no entra, se resuelve con columnas prioritarias o filas
  apiladas, no con scroll horizontal silencioso.

### Implementación

- Un solo componente/wrapper (`ChartCard`) con props de título, contexto, acciones,
  estado y children; los charts concretos (Recharts u otro) van dentro del body.
- Los tokens de charts (`--chart-*`) y las clases de tipografía viven en
  `src/frontend/src/index.css`; no se crean colores/tamaños por pantalla.
- No se implementa todavía. El mock de fase 2 es la referencia visual y de estados; la
  implementación debe agregar tests de accesibilidad (rol, nombre, teclado, tabla
  equivalente) y validar los contrastes con `contrast.test.ts`.

## Primitivas existentes

`src/frontend/src/components/ui/`

| Componente       | Estados                                                                     | Ejemplo / nota                                                                                           |
| ---------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `CurrencyInput`  | vacío, escribiendo, blur, focus                                             | `<CurrencyInput value={amount} onChange={setAmount} />`; acepta `id` y usa `inputMode="decimal"`.        |
| `Dialog`         | cerrado, abierto, Escape, backdrop, foco atrapado                           | `<Dialog isOpen={open} onClose={close} title="Editar gasto">…</Dialog>`                                  |
| `EmptyState`     | con/sin acción, `symbolic`, `illustration`                                  | `<EmptyState icon="cash" title="Sin gastos" action={{ label: "Cargar", onClick }} />`                    |
| `Field`          | default, help, error, required                                              | `<Field label="Monto" error={errors.monto}><input /></Field>`; cablea `aria-invalid`/`aria-describedby`. |
| `FilterChip`     | seleccionado/no, `count`, dot, `sm`/`md`, disabled                          | `<FilterChip selected={f === "all"} onClick={...} count={3}>Todos</FilterChip>`                          |
| `Money`          | ARS, USD, negativo, `sm`/`md`/`lg`                                          | `<Money amount={1234.5} />` → `$ 1.234,50`; `MoneyTotals` nunca suma monedas distintas.                  |
| `PageState`      | `loading`, `error`, `empty`, `success`                                      | `<PageState state="loading" skeleton={<SkeletonCard />} />`                                              |
| `Popover`        | cerrado, abierto, `align=left/center/right`                                 | `<Popover isOpen={open} content={<Menu />} onClose={close}><button /></Popover>`                         |
| `ProgressBar`    | valor/max, label accesible                                                  | `<ProgressBar value={12} max={240} label="Cuotas pagadas" />`; usa `.progress-bar`.                      |
| `QueryState`     | loading, error, empty, success, error con datos previos                     | `<QueryState isLoading={q.isLoading} isError={q.isError} onRetry={q.refetch}>{data}</QueryState>`        |
| `RadioCardGroup` | seleccionado/no, flechas, `columns=2/3`                                     | `<RadioCardGroup label="Tipo" value={type} options={options} onChange={setType} />`                      |
| `Select`         | cerrado, abierto, búsqueda, grupos, disabled, valor custom                  | `<Select value={value} onChange={setValue} options={options} />`; ver deuda #517.                        |
| `Skeleton`       | `default`, `text`, `circle`; `SkeletonCard`, `SkeletonRow`, `SkeletonChart` | `<Skeleton className="h-4 w-1/3" variant="text" />`; `aria-hidden`, decorativo.                          |
| `Sparkline`      | con datos (≥2 puntos), sin datos (no renderiza), con/sin `label`            | `<Sparkline data={[1, 3, 2]} label="Tendencia de octubre" />`                                            |
| `Table`          | estática, ordenable, caption visible/oculta, scope fila/columna             | `<Table caption="Gastos"><TableHead>…</TableHead></Table>`                                               |
| `TagChip`        | con/sin acción, editar/eliminar, jerarquía (`depth`)                        | `<TagChip label="Supermercado" color="#26a269" onActivate={...} onEdit={...} onDelete={...} />`          |
| `formatMoney`    | ARS, USD, negativo, totales multi-moneda                                    | Utilidad en `utils/money.ts`; notación única `$ 1.234,50` / `U$S 1.234,50`.                              |

### `Field`

Asocia la etiqueta, el help y el error a un único control. Conserva el `id` y el
`aria-describedby` que ya traiga el control.

```tsx
<Field label="Monto" help="En pesos argentinos" error={errors.monto} required>
  <input inputMode="decimal" />
</Field>
```

- `label` es obligatorio; el `id` se genera si el control no tiene uno.
- `error` setea `aria-invalid`, `aria-errormessage` y agrega el id del error a
  `aria-describedby`.
- `help` se mantiene visible y también se anuncia por `aria-describedby`.
- El control debe aceptar `id`, `required` y atributos `aria-*`.

### `Dialog`

```tsx
<Dialog
  isOpen={open}
  onClose={() => setOpen(false)}
  title="Editar gasto"
  description="Ajustá los datos del movimiento."
  footer={<button type="button">Guardar</button>}
>
  <input aria-label="Comercio" />
</Dialog>
```

- `role="dialog"` con `aria-modal="true"` y `aria-labelledby` al título.
- El foco entra al diálogo al abrir, queda atrapado y vuelve al disparador al cerrar.
- Escape y click en el backdrop llaman a `onClose`.
- Mientras está abierto, los demás hijos de `body` reciben `inert`.
- Es un portal a `body`; asumí un diálogo a la vez.

Para formularios anchos (`2xl`, 896 px / `max-w-4xl`) el header alinea arriba y el
cuerpo scrolleable se configura aparte:

```tsx
<Dialog
  isOpen={open}
  onClose={close}
  title="Nuevo crédito"
  description="Cargá las condiciones."
  size="2xl"
  initialFocusRef={entityRef}
  bodyClassName="p-5"
  footer={
    <>
      <button type="button" onClick={close}>
        Cancelar
      </button>
      <button type="submit" form="loan-form">
        Crear crédito
      </button>
    </>
  }
>
  <form id="loan-form" onSubmit={handleSubmit}>
    <input ref={entityRef} aria-label="Entidad" />
  </form>
</Dialog>
```

- `size` acepta `sm`, `md`, `lg`, `xl` y `2xl`; el default es `lg`.
- `bodyClassName` controla el padding del cuerpo scrolleable (default `p-5`). El
  header y el footer quedan fijos.
- `initialFocusRef` mueve el foco al primer campo al abrir en vez de dejarlo en el
  contenedor. El trap, Escape y la restauración de foco son los mismos.
- El formulario vive dentro de los children y el submit del footer lo referencia con
  `form="loan-form"`, así el footer no scrollea con el cuerpo.
- El fondo usa `.dialog-backdrop` con `--dialog-backdrop` (42 % negro) y
  `--dialog-backdrop-blur` (2 px). El blur sólo se aplica si el navegador soporta
  `backdrop-filter` y se desactiva con `prefers-reduced-transparency: reduce`. No se
  usa en side panels ni drawers.

### `RadioCardGroup`

```tsx
<RadioCardGroup
  label="Tipo de crédito"
  value={type}
  options={typeOptions}
  onChange={setType}
  columns={3}
/>
```

- `role="radiogroup"` con tarjetas `role="radio"` y `aria-checked`.
- Las flechas mueven selección y foco; sólo la tarjeta elegida entra al tab order.
- `columns` acepta `2` o `3` (default `3`).

### `ProgressBar`

```tsx
<ProgressBar
  value={12}
  max={240}
  label="Cuotas pagadas de Hipotecario Banco Galicia"
/>
```

- Envuelve un `<progress>` nativo: el lector anuncia valor y máximo, y `label` es el
  nombre accesible.
- `className` se suma a `.progress-bar`; el caption visible ("12 de 240 pagas") lo
  pone el consumidor.

### `Money`

```tsx
<Money amount={1234.5} />            {/* $ 1.234,50 */}
<Money amount={7} currency="USD" />  {/* U$S 7,00 */}
<Money amount={-123} />              {/* -$ 123,00 */}
<MoneyTotals items={totals} />       {/* $ 30.000,00 + U$S 7,00 */}
```

No formatea por su cuenta: delega en `formatMoney`/`formatMoneyTotals` de
`src/frontend/src/utils/money.ts`. `size` sólo cambia el tamaño tipográfico.

### `PageState`

```tsx
{
  query.isLoading && (
    <PageState state="loading" skeleton={<SkeletonCard lines={4} />} />
  );
}
{
  query.isError && <PageState state="error" onRetry={query.refetch} />;
}
{
  query.isEmpty && <PageState state="empty" emptyTitle="Sin gastos" />;
}
<PageState state="success">{content}</PageState>;
```

Cada estado es excluyente en el tipo: `loading` no acepta `children`, `success` los
exige. `loading` marca `aria-busy="true"` y los otros tres delegan en `QueryState`, por
lo que heredan `role="alert"`, retry y `EmptyState`.

### `Table`

```tsx
<Table caption="Gastos de octubre">
  <TableHead>
    <TableRow>
      <TableHeaderCell>Fecha</TableHeaderCell>
      <TableHeaderCell sort={sort} onSort={toggleSort}>
        Monto
      </TableHeaderCell>
    </TableRow>
  </TableHead>
  <TableBody>
    <TableRow>
      <TableHeaderCell scope="row">Total</TableHeaderCell>
      <TableCell>$ 1.000,00</TableCell>
    </TableRow>
  </TableBody>
</Table>
```

- `caption` es el nombre accesible de la tabla; `captionHidden` lo oculta visualmente
  sin sacarlo del árbol de accesibilidad.
- `TableHeaderCell` usa `scope="col"` por defecto; `scope="row"` para encabezados de
  fila.
- `sort` se traduce directo a `aria-sort` y `onSort` envuelve el contenido en un
  `<button>` dentro del `<th>`. Sin `onSort`, el header es estático y no anuncia estado.

### `QueryState` y `Skeleton`

`QueryState` cubre los cuatro estados de una lectura y conserva datos previos cuando la
refetch falla (`QueryErrorBanner` + retry). `Skeleton`, `SkeletonCard`, `SkeletonRow` y
`SkeletonChart` son los placeholders: `aria-hidden` cuando son decorativos y
`aria-label="Cargando..."` en los bloques que representan una región.

### `EmptyState`

`symbolic` (default) para espacios secundarios; `illustration` para el primer vacío de
una vista principal. La acción es opcional y el título funciona como nombre accesible.

## Primitivas que faltan

| Primitiva    | Reemplaza a                          | Requisito                                                        |
| ------------ | ------------------------------------ | ---------------------------------------------------------------- |
| `Badge`      | Estados con color + texto            | Variante accesible (color + ícono + texto)                       |
| `ChartCard`  | Cards de gráfico hechas por pantalla | Patrón cross-site de la sección “ChartCard”; implementación pendiente |

## Reglas de composición

1. **Nada de `style={{}}`** nuevo en pantallas núcleo. Si falta un valor, se agrega al
   token set. Las excepciones actuales están en el baseline del lint.
2. **Nada de `var(--` anidado.** `text-[var(--text-[var(--text-secondary)])]` no es CSS
   válido. El gate también rechaza `var(--token)` sin fallback cuando el token no existe.
   La deuda existente vive en `config/css_class_baseline.json` y solo achica.
3. **Un solo `<h1>` por pantalla** y jerarquía sin saltos.
4. **Todo elemento clickeable es `<button>` o `<Link>`.** Nunca `div`/`span`/`tr` con
   `onClick`.
5. **Estados distinguibles sin color:** ícono + texto + color.
6. **Espaciado en múltiplos de 4 px**, usando las utilidades existentes.
7. **Montos ≥ 14 px y datos ≥ 12 px.** El gate falla si aparece un `text-[<12px]` nuevo.

## Verificación

```bash
cd src/frontend
npx vitest run src/utils/contrast.test.ts src/pages/BudgetPage.status.test.tsx
npx tsc --noEmit
npx prettier --check src/

cd ../..
python config/scripts/validate_css_classes.py
```

Si el lint marca deuda nueva, se corrige. Si se resuelve deuda existente, se baja el
número en `config/css_class_baseline.json` (`--write-baseline` lo regenera desde cero).

## Cómo agregar un componente

1. Verificá que no exista algo equivalente en `components/ui/`.
2. Definí estados: default, hover, focus-visible, disabled, loading, error.
3. Documentá acá con una fila en la tabla y un ejemplo.
4. Agregá un test de accesibilidad (rol, nombre accesible, teclado).
5. Si introduce un token nuevo, justificá por qué no alcanza uno existente y sumalo al
   test de contraste.
