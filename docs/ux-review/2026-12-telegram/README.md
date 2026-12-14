# Oikonomia · Bot + Mini App · Revisión UX/UI

Revisión estática de diciembre 2026 sobre el bot de Telegram y el Quick View de la Mini App.

## Cómo levantarla

```bash
python3 -m http.server 4173 --directory docs/ux-review/2026-12-telegram
```

Abrí <http://localhost:4173>. No requiere build, backend ni datos reales.

## Qué incluye

- **Diagnóstico** de los tres contratos duplicados (chat, Quick View, plataforma).
- **Criterios compartidos**: identidad Oikonomia/Niko, voz, anatomía de mensaje y vocabulario.
- **10 escenarios con antes/después**: 5 del bot y 5 de la Mini App.
- **15 hallazgos** con evidencia `archivo:línea`, severidad y fix.
- **Plan** por impacto/esfuerzo y tres guardas de test para evitar la próxima regresión.
- **Tema claro/oscuro** en los dispositivos, tabs interactivos y progreso de lectura.

## Archivos

| Archivo | Uso |
|---|---|
| `index.html` | Contenido, mocks y secciones |
| `styles.css` | Shell editorial + teléfonos de Telegram y Mini App |
| `app.js` | Tabs, tema de los mocks, índice y progreso |

## Límites

Los mocks son recreaciones HTML/CSS, no capturas de Telegram ni de la app. No se usó
producción ni un cliente real de Telegram. El objetivo es discutir decisiones de UX/UI,
no medir píxeles finales.

## Decisión de identidad

**Oikonomia** es el producto; **Niko** es el asistente que habla en el bot;
**@NikoFin_bot** es el handle. La Mini App firma Oikonomia.
