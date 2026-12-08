# Referencias visuales — Créditos

Estas piezas son la referencia visual aprobada durante el diseño del panel de créditos
(issue #700). No son código de producción: el HTML es un mockup autocontenido con datos
ficticios.

## Archivos

- `loans-left-panel.png`: captura del panel izquierdo (sidebar + lista de créditos) sin el
  modal, para ver la jerarquía y las cards con claridad.
- `loans-left-panel-blur.png`: captura del panel izquierdo con el modal abierto y el fondo
  difuminado.
- `loans-ui-mockup.html`: mockup navegable completo. Se abre directo en el navegador; no
  necesita servidor ni dependencias.

## Qué preservar en una mejora futura de UI

- **Panel izquierdo**: sidebar de la app + panel de créditos con cards, estado, progreso,
  cuota, TNA y próximo vencimiento. La jerarquía y el espaciado del mockup.
- **Modal**: overlay oscuro `rgba(0,0,0,.42)` con `backdrop-filter: blur(2px)`, formulario
  por secciones, footer fijo y resumen lateral.
- **Selectores**: cards para 2–4 opciones (tipo de crédito, moneda), combobox con búsqueda
  para listas largas (entidad) y select nativo como fallback.
- **Accesibilidad**: foco visible, labels, navegación por teclado, contraste AA y estados
  que no dependan sólo del color.

## Notas

- Los datos son ficticios. En particular, las 228 cuotas del ejemplo son `240 - 12`; no son
  una regla del negocio.
- El mockup incluye la pestaña **Proyección**, el simulador de prepago con la regla B
  (mantener plazo, bajar cuota) y la comisión con exención por 25% del plazo o 180 días.
- Cualquier implementación real debe usar los tokens de `src/frontend/src/index.css` y los
  componentes existentes, no copiar el CSS del mockup tal cual.
