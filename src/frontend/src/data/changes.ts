import type { IconName } from "../components/SymbolicIcon";

export interface ChangeFeature {
  title: string;
  icon: IconName;
  color: string;
  description: string;
}

export interface ChangeVersion {
  version: string;
  date: string;
  title: string;
  summary?: string;
  features: ChangeFeature[];
  previous?: string;
}

export const LATEST_VERSION = "v1.10";

export const CHANGES: ChangeVersion[] = [
  {
    version: "v1.10",
    date: "18 de Diciembre, 2026",
    title: "Presupuesto mensual, reportes HTML y créditos más claros",
    summary:
      "Todo lo publicado en la serie 1.9.x, reunido y llevado un paso más: el presupuesto ahora es un plan mensual editable con paraguas 20%, los reportes se leen y exportan en HTML, los créditos suman adelantos con impacto, proyección y borrado seguro, y Telegram y la Mini App quedan alineados con la web. Además, tema, comprobantes y credenciales de inversiones más protegidos.",
    previous: "v1.9",
    features: [
      {
        title: "📊 Presupuesto mensual y paraguas 20%",
        icon: "chart-bar",
        color: "#3584e4",
        description:
          "Rediseñamos Presupuesto con tres tarjetas claras —Necesidades, Gustos y Ahorro · 20%— y un editor de plan donde cargás los tres sobres a mano, sin pedir ingresos. Cada mes arranca copiando el anterior y los meses pasados quedan congelados. El 20% suma Ahorro/Inversión manual (independiente de Inversiones) y Adelantos de capital que llegan solos desde Créditos, con seguimiento mensual y acumulado desde el mes de estreno. Si las categorías superan un sobre, el editor avisa y ofrece subirlo antes de guardar.",
      },
      {
        title: "🏦 Créditos con adelantos, proyección y borrado seguro",
        icon: "bank",
        color: "#2ec27e",
        description:
          "Los adelantos de capital se unifican en una pestaña con historial, impacto real en interés, cuota, saldo y cuotas anuladas, y proyección contractual vs. real con un plan mensual opcional plegado. Podés editar solo la próxima cuota y ahora eliminar un crédito mal cargado: el borrado pide una confirmación extra, se lleva cronograma, cuotas, adelantos e instantáneas del crédito, y deja de sumar esos adelantos al 20% de Presupuesto.",
      },
      {
        title: "🧾 Reportes mensuales en HTML",
        icon: "list",
        color: "#e5a50a",
        description:
          "El reporte del mes se abre inline con pestañas Resumen y Créditos, y también se exporta como HTML autónomo con tema claro/oscuro, hover y CSS de impresión. Compara contra los últimos 3 meses, destaca lo nuevo o lo que persiste, propone contexto para el próximo mes y muestra el impacto del último adelanto. La lectura ahora es más corta y legible.",
      },
      {
        title: "⚡ Acciones más simples y mobile más liviano",
        icon: "sparkles",
        color: "#e66100",
        description:
          "Gastos suma un menú ⋯ de 44 px en cada fila con ver detalle, editar, cambiar categoría, cambiar cuenta y eliminar. Nuevo gasto abre en modo Manual con Comprobante como opción explícita y Más opciones para etiquetas, notas y cuotas. En el teléfono el header y la búsqueda ganan espacio, Más suma Importar y Guía, y Novedades usa el diálogo accesible compartido.",
      },
      {
        title: "✈️ Telegram y Mini App alineados",
        icon: "telegram",
        color: "#8b5cf6",
        description:
          "Menú, /ayuda y teclado salen de un solo registry de comandos. Editar funciona de punta a punta con tarjeta de guardado y acciones Editar + Deshacer; el dispatch quedó corregido para que audio/foto reciban una sola respuesta y /cancelar responda una sola cosa. La Mini App suma tokens correctos, safe area, Quick Summary con KPIs estables, Quick Budget con promedio/proyección/moneda, Quick Upcoming de 30 días y una guía detallada ruteada.",
      },
      {
        title: "🌗 Tema, comprobantes y seguridad",
        icon: "lock",
        color: "#c01c28",
        description:
          "El cambio de tema claro/oscuro se muda al header del sidebar y al header mobile, sin toggle duplicado en Mi cuenta. Las imágenes de comprobantes resuelven el medio de pago detectado sin guardar dígitos de tarjeta. Las credenciales de brokers de Inversiones quedan cifradas y fuera de la API de administración y settings: si estuvieron visibles, conviene rotarlas. También se corrigió el envío de emails transaccionales.",
      },
    ],
  },
  {
    version: "v1.9",
    date: "9 de Diciembre, 2026",
    title: "Una interfaz más clara, con tus créditos a la vista",
    summary:
      "Renovamos Dashboard, Categorías, Presupuestos, Programados e Inversiones con un sistema visual común, Source Sans 3 y tarjetas más legibles. Mantenemos el seguimiento de créditos y UVA, ahora integrado al nuevo Dashboard, y llevamos el contraste a AA en light y dark.",
    previous: "v1.8",
    features: [
      {
        title: "🎨 Una interfaz más clara",
        icon: "sparkles",
        color: "#1c71d8",
        description:
          "Un mismo PageHeader, una SummaryBar de 4 celdas y ChartCards con un solo título y la leyenda fuera del gráfico. En desktop las filas de dos cards quedan 6/6; Source Sans 3 y la marca Oikonomia ordenan la lectura en toda la app.",
      },
      {
        title: "🏦 Créditos y UVA, siempre a mano",
        icon: "bank",
        color: "#3584e4",
        description:
          "No se pierde el seguimiento de créditos hipotecarios, prendarios y personales: cronograma francés, UVAs con valuación BCRA, pago de cuotas, precancelación y proyección. La deuda también se ve en el nuevo Dashboard y el grupo familiar puede consultarla.",
      },
      {
        title: "📊 Dashboard y Categorías B",
        icon: "chart-donut",
        color: "#e5a50a",
        description:
          "El Dashboard suma una barra de resumen y cuatro cards analíticas 6/6. Categorías deja el treemap y pasa a barras horizontales con drill-down, detalle de tendencia, top de comercios y acceso directo a los gastos.",
      },
      {
        title: "💼 Presupuestos, Programados e Inversiones",
        icon: "chart-bar",
        color: "#2ec27e",
        description:
          "Presupuesto vs gasto por grupo, carga mensual, composición por tipo y brokers. Inversiones separa ARS y USD en el resumen, calcula las participaciones con el tipo de cambio y deja la tabla sin scroll horizontal en el teléfono.",
      },
      {
        title: "📱 Mejor en el teléfono",
        icon: "smartphone",
        color: "#8b5cf6",
        description:
          "Acciones y filtros con objetivos de 44 px, headers que no se pisan, cards apiladas y tablas que muestran la información importante sin desbordar. El período y las acciones principales quedan a mano.",
      },
      {
        title: "♿ Accesibilidad y contraste",
        icon: "lock",
        color: "#c01c28",
        description:
          "La paleta primaria y los textos de estado cumplen AA en light y dark. Los captions accesibles de los gráficos quedan ocultos visualmente, la cuenta tiene un nombre accesible y las verificaciones de axe quedan en cero en las pantallas principales.",
      },
    ],
  },
  {
    version: "v1.8",
    date: "8 de Diciembre, 2026",
    title: "Créditos, UVA y una deuda más clara",
    summary:
      "Sumamos el seguimiento de créditos hipotecarios, prendarios y personales: cronograma francés, UVAs con valuación BCRA, pago de cuotas, precancelación, proyección y un KPI propio de deuda.",
    previous: "v1.7",
    features: [
      {
        title: "🏦 Créditos en un solo lugar",
        icon: "bank",
        color: "#3584e4",
        description:
          "Hipotecarios, prendarios y personales con saldo, cuota, TNA/TEA, progreso y próximo vencimiento. Todo el panel en una sola página, con filtros por tipo y créditos cerrados.",
      },
      {
        title: "📅 Cronograma y cuotas",
        icon: "installments",
        color: "#2ec27e",
        description:
          "Sistema francés para créditos nuevos o ya comenzados: cargá el saldo actual, las cuotas restantes y las pagas. Las cuotas se marcan como pagas y el próximo vencimiento avanza solo.",
      },
      {
        title: "📈 UVA sin sorpresas",
        icon: "chart-bar",
        color: "#e5a50a",
        description:
          "Los créditos UVA se muestran en UVAs y sólo las próximas 5 cuotas se estiman en pesos con el valor BCRA. El valor se actualiza el día 1 de cada mes y las fechas de vencimiento no cambian.",
      },
      {
        title: "💸 Precancelación y proyección",
        icon: "cash",
        color: "#8b5cf6",
        description:
          "Simulá un adelanto de capital: mantenés el plazo y baja la cuota; si el saldo llega a 0, se eliminan las cuotas restantes. La proyección compara el saldo con y sin adelantos mensuales y estima el ahorro de intereses.",
      },
      {
        title: "🧾 Carga guiada",
        icon: "sparkles",
        color: "#e66100",
        description:
          "El formulario se adapta: si cargás cuotas pagas, pasa a crédito en curso y pide saldo, cuotas restantes y próximo vencimiento. Entidad con búsqueda, resumen lateral y comisión con exención por 25% del plazo o 180 días.",
      },
      {
        title: "👨‍👩‍👧 Deuda compartida",
        icon: "users",
        color: "#9141ac",
        description:
          "El grupo familiar puede ver los créditos; sólo el dueño los edita. El Dashboard suma un KPI propio de deuda y la página muestra el avance de cada crédito.",
      },
    ],
  },
  {
    version: "v1.7",
    date: "15 de Noviembre, 2026",
    title: "Cuotas, captura múltiple y un asistente que acompaña",
    summary:
      "Recuperamos la detección de cuotas y la división desde un total, sumamos captura de varios gastos por imagen o audio, el asistente acoplado, filtros guardados, recurrencias que se ejecutan solas y una sesión más segura. La base también se actualizó a React 19, Recharts 3 y TypeScript 6.",
    previous: "v1.6",
    features: [
      {
        title: "💳 Cuotas desde el total",
        icon: "installments",
        color: "#3584e4",
        description:
          "La app vuelve a detectar cuotas en texto, audio, notificaciones y fotos. Si cargás el total y la cantidad de cuotas, lo divide y programa las futuras; si ya estás en una cuota en curso (3 de 12), registra esa y programa las que siguen. La leyenda y la vista previa te muestran el reparto antes de guardar.",
      },
      {
        title: "🧾 Varios gastos en una captura",
        icon: "sparkles",
        color: "#2ec27e",
        description:
          "Una imagen o un audio puede traer más de un gasto. En la web se abre una cola “Gasto 1 de N” con Guardar y siguiente, Omitir y un resumen final; en Telegram se guardan todos con Deshacer todo. Un ticket con varios ítems sigue siendo un solo gasto.",
      },
      {
        title: "🤖 Asistente acoplado",
        icon: "bot",
        color: "#8b5cf6",
        description:
          "El asistente se puede acoplar como panel lateral, arrastrar y redimensionar, y recuerda el modo y el ancho. La página cede espacio en vez de quedar tapada; en el teléfono sigue abriéndose a pantalla completa. Los diálogos y el donut del Dashboard se acomodan al panel.",
      },
      {
        title: "🔎 Gastos más rápidos",
        icon: "search",
        color: "#e5a50a",
        description:
          "Filtros por varias categorías a la vez, vistas guardadas con nombre, barra de filtros unificada y fija al hacer scroll, paginación con el total real y una tabla más accesible. La página de Gastos queda sin gráficos duplicados.",
      },
      {
        title: "🔔 Notificaciones y bot",
        icon: "bell",
        color: "#e66100",
        description:
          "Eliminar todas las notificaciones con confirmación y rollback, detalle en overlay y acciones más claras. En Telegram, el mensaje guardado muestra primero la categoría y las cuotas en la línea del monto; las capturas se guardan directo y Deshacer queda en /deshacer.",
      },
      {
        title: "🔁 Recurrencias que se ejecutan solas",
        icon: "settings",
        color: "#9141ac",
        description:
          "Las suscripciones confirmadas se convierten en gastos reales cuando vence su fecha, con un aviso agrupado. Las proyecciones se reconcilian con el resumen importado para no duplicar, y las sugerencias automáticas solo avanzan su fecha hasta que las confirmes. Cuotas y Recurrentes comparten el mismo modal.",
      },
      {
        title: "💵 Dólar, sesión y privacidad",
        icon: "lock",
        color: "#c01c28",
        description:
          "El dólar para presupuesto usa BNA y cae al último valor BNA con aviso; el de inversiones mantiene la cadena de mercado. La sesión pasa a refresh token rotativo con detección de reuso, el login de Telegram valida state y el hilo del asistente se borra al cerrar sesión (la persistencia ahora es opt-in y expira a los 7 días).",
      },
    ],
  },
  {
    version: "v1.6",
    date: "30 de Octubre, 2026",
    title: "Captura inteligente, asistente renovado y una app más clara",
    summary:
      "Capturá gastos por voz o escaneando un comprobante, hablá con un asistente que analiza hasta doce meses y trabajá más rápido con notificaciones, búsqueda y presupuesto rediseñados.",
    previous: "v1.5",
    features: [
      {
        title: "🎙️ Captura por voz y foto",
        icon: "sparkles",
        color: "#3584e4",
        description:
          "Dictá tu gasto desde el asistente con el botón de micrófono, o escaneá un comprobante desde el modal de gasto para completar monto, descripción, fecha y moneda. El bot de Telegram también acepta audios y fotos.",
      },
      {
        title: "🤖 Asistente renovado",
        icon: "bot",
        color: "#8b5cf6",
        description:
          "Nuevo panel centrado, un solo hilo y un selector de ventana de 3, 6 o 12 meses. Las sugerencias se envían con un toque, las respuestas se leen como markdown y Limpiar pide confirmación.",
      },
      {
        title: "🔔 Notificaciones en la barra lateral",
        icon: "bell",
        color: "#e5a50a",
        description:
          "Notificaciones tiene su lugar en la barra lateral y su propia página. El texto se muestra completo, se borra con un clic y cada aviso te lleva al lugar correcto.",
      },
      {
        title: "🔎 Gastos más rápidos",
        icon: "search",
        color: "#2ec27e",
        description:
          "Buscá por descripción, nota o categoría con contador en vivo y Escape para limpiar. Los filtros también mueven las estadísticas, la selección masiva queda siempre disponible y categoría/cuenta se editan en la fila.",
      },
      {
        title: "📊 Presupuesto y Dashboard rediseñados",
        icon: "chart-bar",
        color: "#e66100",
        description:
          "Presupuesto con edición por fila, barra de ritmo diario y panel de ayuda. El Dashboard suma comparación contra el mismo día del mes anterior, proyección de cierre, leyendas unificadas y opción de ocultar cuentas vacías.",
      },
      {
        title: "📱 Mini App y accesibilidad",
        icon: "smartphone",
        color: "#9141ac",
        description:
          "La Mini App gana paridad visual en QuickBudget y un resumen mensual comparativo. En toda la app: diseño alineado a GNOME 50, foco visible, teclado y contraste corregidos, y más ancho útil en pantallas grandes.",
      },
    ],
  },
  {
    version: "v1.5",
    date: "24 de Septiembre, 2026",
    title: "Sistema de Tags, Cuentas como Tags y Dashboard Enriquecido",
    previous: "v1.4",
    features: [
      {
        title: "📂 Clasificación Unificada",
        icon: "tag",
        color: "#3584e4",
        description:
          "Nuevo sistema para organizar tus gastos: categorías, cuentas y etiquetas personalizadas en una sola página con búsqueda y edición rápida.",
      },
      {
        title: "🏦 Cuentas Flexibles",
        icon: "bank",
        color: "#2ec27e",
        description:
          "Tus tarjetas y cuentas ya no son obligatorias. Ahora son métodos de pago opcionales que podés crear, editar y reorganizar libremente. Los gastos viejos se migraron automáticamente.",
      },
      {
        title: "📊 Gastos: columna Cuenta",
        icon: "list",
        color: "#e5a50a",
        description:
          "Nueva columna 'Cuenta' en el listado de gastos con chip de color. Filtros separados para cuenta y etiqueta. Los ingresos ahora aparecen en verde.",
      },
      {
        title: "🧩 Modal renovado: Cuenta + Etiquetas",
        icon: "sparkles",
        color: "#8b5cf6",
        description:
          "Al crear o editar un gasto, elegí la cuenta (single-select) y agregá etiquetas personalizadas por separado. También en el Mini App de Telegram.",
      },
      {
        title: "🍩 Dashboard con detalle por cuenta",
        icon: "chart-donut",
        color: "#e5a50a",
        description:
          "Gastos por Cuenta y por Categoría ahora muestran montos del mes, sparklines de tendencia y total. Carga de Cuotas con KPI y sparkline del mes actual.",
      },
      {
        title: "⌨️ UX: Escape, title-case, acciones hover",
        icon: "settings",
        color: "#9141ac",
        description:
          "Escape cierra los diálogos de categoría y tags. Descripciones en title-case. Acciones de fila aparecen en hover. Iconos SVG simbólicos reemplazan emojis en toda la app.",
      },
    ],
  },
  {
    version: "v1.4",
    date: "6 de Septiembre, 2026",
    title: "Reportes del Bot, Edición de Gastos y Quick View",
    previous: "v1.3",
    features: [
      {
        title: "🤖 Reportes Inline del Bot",
        icon: "chart-bar",
        color: "#3584e4",
        description:
          "Nuevos comandos /presupuesto, /gastos, /cuotas, /suscripciones y /ayuda. Consultá tu estado financiero directamente en el chat de Telegram.",
      },
      {
        title: "✏️ Edición de Gastos (48h)",
        icon: "list",
        color: "#2ec27e",
        description:
          "Comando /editar para modificar gastos de las últimas 48 horas. Elegí el campo, ingresá el nuevo valor y confirmá con diff visual. Registro de auditoría incluido.",
      },
      {
        title: "📸 Imágenes de Reportes",
        icon: "chart-donut",
        color: "#e5a50a",
        description:
          "Botón en cada reporte del bot para generar una imagen PNG renderizada con Playwright. Budget status, resumen semanal/mensual y cuotas próximas.",
      },
      {
        title: "📱 Quick View Mini App",
        icon: "smartphone",
        color: "#8b5cf6",
        description:
          "La Mini App de Telegram ahora arranca con una vista liviana: KPIs, categorías con color real, gastos recientes, presupuesto y próximos pagos. Botón para cambiar a la plataforma completa.",
      },
      {
        title: "💱 Soporte Multi-Moneda",
        icon: "sparkles",
        color: "#2ec27e",
        description:
          "Los reportes del bot, imágenes PNG y Quick View ahora distinguen correctamente entre gastos en ARS y USD. Totales separados y formato por moneda.",
      },
      {
        title: "🔔 Notificaciones de Cuotas y Suscripciones",
        icon: "bell",
        color: "#e5a50a",
        description:
          "Avisos por Telegram e in-app antes del vencimiento de tus cuotas y cobros recurrentes, y confirmación cuando una cuota se registra. Canal configurable por usuario.",
      },
    ],
  },
  {
    version: "v1.3",
    date: "31 de Agosto, 2026",
    title: "Telegram Mini App e Inicio de Sesión con Telegram",
    previous: "v1.2",
    features: [
      {
        title: "Telegram Mini App",
        icon: "telegram",
        color: "#3584e4",
        description:
          "Abrí toda la app de Oikonomia desde dentro de Telegram, sin salir del chat. Registrá gastos, revisá reportes y gestioná tus finanzas en una Mini App completa con tu tema y colores.",
      },
      {
        title: "Inicio de Sesión con Telegram",
        icon: "telegram",
        color: "#2ec27e",
        description:
          "Iniciá sesión con un solo toque usando tu cuenta de Telegram. Disponible tanto en la Mini App como en la web con el Login Widget.",
      },
      {
        title: "Detección de Tarjetas Mejorada",
        icon: "list",
        color: "#e5a50a",
        description:
          "El bot ahora reconoce mejor las notificaciones de tu banco. Detección accent-insensible, nuevos patrones Santander, y coincidencia fuzzy entre variantes de la misma tarjeta.",
      },
      {
        title: "Suscripciones Más Inteligentes",
        icon: "sparkles",
        color: "#8b5cf6",
        description:
          "Las suscripciones detectadas automáticamente ya no reaparecen después de ser eliminadas. Coincidencia fuzzy entre variantes de merchant (ej: MAKRO / MAKRO PILAR).",
      },
      {
        title: "Mejoras Visuales",
        icon: "chart-bar",
        color: "#3584e4",
        description:
          "Fechas agrupadas inteligentes en gastos: al ordenar por fecha, los headers de agrupación muestran la fecha; al ordenar por otro campo, se muestra en cada fila. Modal de detalle simplificado.",
      },
    ],
  },
  {
    version: "v1.2",
    date: "29 de Julio, 2026",
    title: "Gastos Programados y Mejoras Visuales",
    previous: "v1.1",
    features: [
      {
        title: "Página de Programados",
        icon: "installments",
        color: "#2ec27e",
        description:
          "Unificamos cuotas y gastos recurrentes en una sola página. Ahora podés ver todos tus compromisos de pago en un solo lugar, con filtros para separar cuotas de suscripciones.",
      },
      {
        title: "Gestión de Suscripciones",
        icon: "sparkles",
        color: "#8b5cf6",
        description:
          "La IA detecta automáticamente tus gastos recurrentes. Podés pausar, editar o eliminar suscripciones directamente desde la página de Programados.",
      },
      {
        title: "Mejoras en el Gráfico de Tendencia",
        icon: "chart-bar",
        color: "#3584e4",
        description:
          "El gráfico de tendencia mensual ahora muestra una línea de tendencia y está más prominente en la página.",
      },
      {
        title: "Validación de Email",
        icon: "settings",
        color: "#e5a50a",
        description:
          "Ahora validamos que los emails sean reales al registrarse. Bloqueamos dominios falsos y verificamos que el dominio exista.",
      },
    ],
  },
  {
    version: "v1.1",
    date: "28 de Julio, 2026",
    title: "Encriptación y Seguridad",
    previous: "v1.0",
    features: [
      {
        title: "Encriptación de Datos",
        icon: "settings",
        color: "#8b5cf6",
        description:
          "Todos los datos sensibles están protegidos con encriptación AES-128. Nombres, tarjetas, gastos e inversiones están seguros incluso ante accesos no autorizados a la base de datos.",
      },
      {
        title: "Búsqueda Inteligente",
        icon: "chart-bar",
        color: "#3584e4",
        description:
          "Buscá por categoría, banco, persona o descripción. Los tokens de búsqueda funcionan incluso con datos encriptados.",
      },
      {
        title: "Seguridad del Bot de Telegram",
        icon: "telegram",
        color: "#2ec27e",
        description:
          "El bot ahora utiliza verificación HMAC para búsquedas O(1). Las identificaciones de chat están protegidas con hashes criptográficos.",
      },
      {
        title: "Migración Segura",
        icon: "settings",
        color: "#e5a50a",
        description:
          "Scripts de migración con dry-run, verificación y rollback automático. La base de datos está protegida durante cada actualización.",
      },
    ],
  },
  {
    version: "v1.0",
    date: "15 de Julio, 2026",
    title: "Lanzamiento Inicial",
    features: [
      {
        title: "Dashboard Inteligente",
        icon: "chart-bar",
        color: "#3584e4",
        description:
          "Vista completa de tus finanzas con gráficos interactivos, KPIs y comparativas mensuales.",
      },
      {
        title: "Registro de Gastos",
        icon: "list",
        color: "#2ec27e",
        description:
          "Registrá gastos desde la web o Telegram con parseo inteligente y categorización automática.",
      },
      {
        title: "Bot de Telegram",
        icon: "telegram",
        color: "#3584e4",
        description:
          "Mandá mensajes naturales como 'gasté 1500 en farmacity' y registrá gastos al instante.",
      },
      {
        title: "Categorización con IA",
        icon: "sparkles",
        color: "#e5a50a",
        description:
          "La inteligencia artificial categoriza tus gastos automáticamente basándose en la descripción y tu historial.",
      },
      {
        title: "Presupuestos por Categoría",
        icon: "chart-bar",
        color: "#8b5cf6",
        description:
          "Distribuí tu ingreso en Necesidades, Gustos y Ahorro. Recibí alertas cuando te acercás al límite.",
      },
      {
        title: "Reportes Mensuales",
        icon: "chart-donut",
        color: "#2ec27e",
        description:
          "Reportes automáticos con gráficos de categorías, tendencias y análisis de la IA.",
      },
      {
        title: "FABs Consolidados en Mobile",
        icon: "sparkles",
        color: "#3584e4",
        description:
          "En mobile, ahora hay un solo botón flotante por pantalla. En páginas con su propio botón de crear gasto, el FAB abre directamente el asistente IA. En el resto, un speed-dial despliega ambas acciones.",
      },
    ],
  },
];

export function getVersion(version: string): ChangeVersion | undefined {
  return CHANGES.find((v) => v.version === version);
}

export function getLatestVersion(): ChangeVersion {
  return CHANGES[0];
}
