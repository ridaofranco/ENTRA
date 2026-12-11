/**
 * IDIOMA DE ENTRÁ: español por default, inglés automático si el comprador no
 * habla español. Espeja el patrón ya aprobado de PASE (`pase/src/i18n.ts`).
 *
 * ── QUÉ CUBRE ──
 * SOLO el flujo de COMPRA (lo que ve un comprador extranjero): cartelera,
 * detalle del evento, checkout, confirmación y reclamo de transferencia.
 * El panel de productor/admin queda en español a propósito: lo usa el equipo
 * de la casa y no hay razón para traducir 15 pantallas que nadie de afuera ve.
 *
 * ── CÓMO DECIDE, en este orden ──
 * 1. `?lang=en` en la URL (para links que se comparten a audiencias en inglés).
 * 2. La elección manual guardada (`localStorage`, clave `entra_lang`).
 * 3. Si es un buscador (Googlebot, Bing…), español: es el idioma de la URL sin `?lang=`.
 * 4. El idioma del navegador: si no arranca con `es`, va en inglés.
 * 5. Español.
 *
 * A diferencia de PASE (que resuelve una vez por render), ENTRÁ es una SPA con
 * un switcher en el navbar: `useLang()` usa useSyncExternalStore para que TODAS
 * las pantallas re-rendericen al instante cuando el comprador cambia de idioma.
 */
import { useSyncExternalStore } from 'react';

export type Lang = 'es' | 'en';

const CLAVE = 'entra_lang';

// Rastreadores de buscadores e IA que corren JavaScript.
const ES_BUSCADOR = /Googlebot|Google-InspectionTool|GoogleOther|Storebot-Google|bingbot|BingPreview|DuckDuckBot|YandexBot|Applebot|Baiduspider|PetalBot|GPTBot|OAI-SearchBot|ChatGPT-User|ClaudeBot|Claude-User|PerplexityBot/i;

export function detectarIdioma(): Lang {
  try {
    // 1. Forzado por URL (links compartidos: entratickets.com/evento/x?lang=en)
    const enUrl = new URLSearchParams(window.location.search).get('lang');
    if (enUrl === 'en' || enUrl === 'es') {
      localStorage.setItem(CLAVE, enUrl);
      return enUrl;
    }
    // 2. Elección manual previa.
    const guardado = localStorage.getItem(CLAVE);
    if (guardado === 'en' || guardado === 'es') return guardado;
    // 3. Los buscadores leen el sitio en español, que es el idioma de cada URL sin `?lang=`.
    //    Googlebot navega con el navegador en inglés (en-US): sin esto, Google veía la home
    //    y la cartelera en inglés bajo un título en español (medido el 16/11/2026).
    if (ES_BUSCADOR.test(navigator.userAgent || '')) return 'es';
    // 4. El idioma del navegador.
    const nav = (navigator.languages?.[0] || navigator.language || 'es').toLowerCase();
    return nav.startsWith('es') ? 'es' : 'en';
  } catch {
    // Sin window (build) o storage bloqueado: español, que es el default.
    return 'es';
  }
}

let idiomaActual: Lang = detectarIdioma();
const oyentes = new Set<() => void>();

export function setLang(l: Lang) {
  idiomaActual = l;
  try {
    localStorage.setItem(CLAVE, l);
  } catch {
    /* si el navegador bloquea el storage, vale para esta visita nada más */
  }
  oyentes.forEach((fn) => fn());
}

export function getLang(): Lang {
  return idiomaActual;
}

/** Hook: el idioma vivo. Cambia el switcher → re-renderiza la pantalla. */
export function useLang(): Lang {
  return useSyncExternalStore(
    (cb) => {
      oyentes.add(cb);
      return () => {
        oyentes.delete(cb);
      };
    },
    () => idiomaActual,
    () => 'es' as Lang,
  );
}

/** Locale para fechas: las fechas también se leen en el idioma del comprador. */
export const dateLocale = (l: Lang): string => (l === 'es' ? 'es-AR' : 'en-US');

// ============================================================================
// LOS TEXTOS. Español = fuente de verdad; `en` está tipado contra `es` para
// que TypeScript avise si a un idioma le falta una clave.
// Los precios NO se tocan: siempre ARS con formatCurrency (es-AR).
// ============================================================================

const es = {
  nav: {
    eventos: 'Eventos',
    productores: 'Productores',
    ayuda: 'Ayuda',
    cuenta: 'Mi cuenta',
  },
  footer: {
    eventos: 'Eventos',
    productores: 'Productores',
    ayuda: 'Ayuda',
    sobre: 'Sobre Nosotros',
    terminos: 'Términos',
    privacidad: 'Privacidad',
    blog: 'Blog',
    vender: 'Vender entradas',
  },
  comun: {
    cargando: 'Cargando...',
    gratis: 'Gratis',
    subtotal: 'Subtotal',
    total: 'Total',
    proximamente: 'PROXIMAMENTE',
    lugarPorConfirmar: 'LUGAR POR CONFIRMAR',
    fechaAConfirmar: 'Fecha a confirmar',
    verOtrosEventos: 'Ver otros eventos',
  },
  // "Mis Tickets" y "Mis Compras". Es donde el comprador vuelve a buscar su QR,
  // y a donde lo manda el propio texto del checkout, así que sigue siendo parte
  // del camino del comprador. La solapa "Mi Cuenta" (cambiar mail, contraseña)
  // queda en español: es gestión de cuenta, no compra.
  perfil: {
    tabTickets: 'Mis Tickets',
    tabCompras: 'Mis Compras',
    tabCuenta: 'Mi Cuenta',
    cerrarSesion: 'Cerrar sesión',
    ticketsCuenta: (n: number): string => (n === 1 ? 'ticket' : 'tickets'),
    comprasCuenta: (n: number): string => (n === 1 ? 'compra' : 'compras'),
    sinTickets: 'No tenés tickets todavía',
    sinTicketsTexto: 'Cuando compres entradas, van a aparecer acá con su código QR.',
    sinCompras: 'No tenés compras todavía',
    sinComprasTexto: 'Tu historial de compras va a aparecer acá.',
    explorarEventos: 'Explorar Eventos',
    valido: 'Válido',
    usado: 'Usado',
    cancelado: 'Cancelado',
    codigo: 'Código',
    tipo: 'Tipo',
    precioPagado: 'Precio pagado',
    base: 'Base',
    fecha: 'Fecha',
    lugar: 'Lugar',
    compradoEl: 'Comprado',
    transferPendiente: 'Transferencia pendiente',
    cancelar: 'Cancelar',
    descargarEntrada: 'Descargar Entrada (PDF)',
    transferirTicket: 'Transferir ticket',
    cancelarTransferencia: 'Cancelar transferencia',
    entradasCuenta: (n: number): string => (n === 1 ? 'entrada' : 'entradas'),
    subtotalEntradas: 'Subtotal entradas',
    cargosServicio: 'Cargos de servicio y procesamiento',
    costoBase: 'Costo base c/u',
    verEvento: 'Ver evento',
  },
  // La home. Es la primera pantalla del flujo de compra y la que más se
  // comparte: si alguien manda entratickets.com a un contacto de afuera, esto
  // es lo único que ve antes de decidir si sigue.
  home: {
    // Un solo hero, el aprobado. No hay variantes que se alternen solas:
    // la home no cambia de cara sin que alguien la edite a mano.
    // Línea chica arriba del título, dentro del h1: dice qué es ENTRÁ con las palabras
    // con las que se busca (ticketera, vender entradas online).
    kicker: 'Ticketera para comprar y vender entradas online',
    tituloA: 'Entradas para',
    tituloB: 'fiestas, shows',
    tituloC: 'y eventos en vivo.',
    enCartelera: 'En Cartelera',
    loQueViene: 'Lo que viene.',
    abierto: 'ABIERTO',
    agotado: 'AGOTADO',
    // «Quedan pocas» con el número real (src/lib/stock.ts). Sin número no hay aviso.
    quedan: (n: number) => (n === 1 ? 'QUEDA 1 ENTRADA' : `QUEDAN ${n} ENTRADAS`),
    vacioTitulo: 'Pronto',
    vacioTexto: 'Ahora no hay eventos a la venta. Los próximos se publican en esta cartelera.',
    organizasKicker: '¿Organizás eventos?',
    organizasTexto: 'Vendés las entradas, cada venta entra directo a tu Mercado Pago y controlás la puerta desde el celular. Quien compra recibe la entrada por mail y no tiene que bajar ninguna aplicación.',
    organizasCta: 'Para productores',
    verEventos: 'Ver eventos',
  },
  cartelera: {
    kicker: 'CARTELERA OFICIAL',
    tituloA: 'Lo que ',
    tituloB: 'viene.',
    bajada:
      'Comprás la entrada sin crearte una cuenta, ves el total antes de pagar y te llega por mail con un QR que se valida una sola vez en la puerta.',
    porQueTitulo: 'Por qué comprar en ENTRÁ',
    beneficios: [
      {
        titulo: 'El precio',
        desc: 'Antes de confirmar ves el precio de la entrada y el cargo por servicio por separado. El total que aparece ahí es el que se cobra.',
      },
      {
        titulo: 'La entrada',
        desc: 'Cada entrada tiene su propio QR y se escanea una sola vez. Si al final no vas, la transferís desde tu perfil y el QR viejo deja de servir.',
      },
      {
        titulo: 'Sin cuenta',
        desc: 'Podés comprar como invitado, sin validar el mail ni inventar una contraseña. Pagás con Mercado Pago y el QR te llega por mail.',
      },
    ],
    buscarPlaceholder: 'Buscá por evento, artista o lugar...',
    categoriaTodos: 'Todos',
    tabProximos: 'Próximos',
    tabPasados: 'Pasados',
    tabTodos: 'Todos',
    filtrarPorFecha: 'Filtrar por fecha',
    errorCargarTitulo: 'Error al cargar eventos',
    errorPermisos: 'Permiso denegado. Revisá las reglas de Firebase Firestore.',
    errorCargarDetalle: (m: string) => `No se pudieron cargar los eventos: ${m}`,
    errorDesconocido: 'error desconocido',
    vacioTitulo: '¿Tu evento acá?',
    vacioBajada: 'Estamos abriendo la cartelera. Si producís, publicá el tuyo y sos de los primeros.',
    vacioCta: 'Publicar mi evento',
    sinResultadosTitulo: 'No encontramos nada con esa búsqueda',
    sinResultadosBajada: 'Probá con otro nombre, otra categoría o mirá toda la cartelera.',
    badgeAbierto: 'ABIERTO',
    badgeEliminado: 'ELIMINADO',
    badgeFinalizado: 'FINALIZADO',
    badgeAgotado: 'AGOTADO',
    badgePendiente: 'PENDIENTE',
    badgeProgramado: 'PROGRAMADO',
    badgePausado: 'VENTA PAUSADA',
    badgePausadoCorto: 'PAUSADO',
    badgeQuedan: (n: number) => (n === 1 ? 'QUEDA 1 ENTRADA' : `QUEDAN ${n} ENTRADAS`),
    ctaOrganizasTitulo: '¿Organizás eventos?',
    ctaOrganizasBajada:
      'Si vendés tus entradas en ENTRÁ cobrás el 100% del precio que ponés, y el cargo por servicio lo paga quien compra.',
    ctaOrganizasBoton: 'Quiero vender entradas',
    ctaOrganizasDuda: 'Tengo una duda',
    // Texto que se precarga en el WhatsApp del CTA de productores.
    ctaOrganizasWhatsapp: '¡Hola! Quiero vender mis eventos con ENTRÁ',
  },
  evento: {
    noEncontrado: 'Evento no encontrado',
    eliminadoTitulo: 'Evento no disponible',
    eliminadoBajada: 'Este evento fue eliminado y ya no está disponible.',
    rangoFechas: (a: string, b: string) => `Del ${a} al ${b}`,
    jornadasCortas: (n: number) => `${n} jornadas`,
    compartir: 'Compartir',
    linkCopiado: 'Link copiado',
    // Barra de compra en celular
    desde: 'Desde',
    comprar: 'Comprar',
    reservar: 'Reservar',
    entradasElegidas: (n: number) => `${n} ${n === 1 ? 'entrada' : 'entradas'}`,
    elegiEntradas: 'Elegí tus entradas',
    agregarCalendario: 'Agregar al calendario',
    sobreEvento: 'Sobre el evento',
    jornadasTitulo: (n: number) => `Jornadas (${n} días)`,
    horaRango: (a: string, b?: string) => `${a}${b ? ` a ${b}` : ''} hs`,
    ubicacion: 'Ubicación',
    verMaps: 'Ver en Google Maps',
    canceladoTitulo: 'Evento cancelado',
    canceladoBajada:
      'El organizador canceló este evento. Si tenías entrada, te mandamos un mail con los detalles.',
    finalizadoTitulo: 'Evento finalizado',
    finalizadoBajada: 'Este evento ya pasó y la venta de entradas está cerrada.',
    pausadoTitulo: 'Venta pausada',
    pausadoBajada:
      'El organizador pausó temporalmente la venta de entradas. Volvé a revisar en un rato.',
    soldOutTitulo: 'SOLD OUT',
    soldOutBajada:
      'Todas las entradas disponibles de todas las tandas fueron vendidas. ¡Nos vemos adentro!',
    verCartelera: 'Ver cartelera',
    reservaTuLugar: 'RESERVÁ TU LUGAR',
    entradas: 'ENTRADAS',
    elegiDias: 'Elegí tus días',
    diaN: (n: number) => `Día ${n}`,
    reservasSoloDias: 'Reservás solo los días que vas a ir.',
    pagasSoloDias: 'Pagás solo por los días que elegís.',
    estadoAbierto: 'ACCESO ABIERTO',
    estadoAgotado: 'AGOTADO',
    estadoFinalizado: 'FINALIZADO',
    estadoProximaTanda: 'PRÓXIMA TANDA',
    estadoQuedan: (n: number) => (n === 1 ? 'QUEDA 1' : `QUEDAN ${n}`),
    cargoServicio: 'Cargo de servicio',
    costoProcesador: 'Procesamiento del pago',
    reserva: 'Reserva',
    totalFinal: 'Total Final',
    entradasCount: (n: number): string => (n === 1 ? 'entrada' : 'entradas'),
    diasCount: (n: number) => `${n} día${n === 1 ? '' : 's'}`,
    elegiUnDia: 'Elegí al menos un día arriba',
    botonReservar: 'RESERVAR',
    botonComprar: 'COMPRAR',
    notaReserva: 'La entrada te llega por mail con su QR. No hace falta crearte una cuenta ni bajar ninguna aplicación.',
    notaCompra: 'El pago lo procesa Mercado Pago y la entrada te llega por mail con su QR. No hace falta crearte una cuenta ni bajar ninguna aplicación.',
    shareTexto: (t: string) => `${t}. Conseguí tus entradas en ENTRÁ`,
    // Archivo .ics de "Agregar al calendario": lo abre la app de calendario del comprador.
    icsDescripcion: 'Evento en ENTRÁ',
    icsArchivo: 'evento',
  },
  checkout: {
    pagoConfirmado: '¡Pago confirmado!',
    pagoEnProceso: 'Pago en proceso',
    pagoNoCompletado: 'El pago no se completó',
    retornoOk:
      'Estamos generando tus entradas. Te las enviamos por email y quedan disponibles en tu perfil. Puede tardar unos segundos en impactar.',
    retornoPendiente:
      'MercadoPago todavía está acreditando el pago. Cuando se apruebe, te enviamos las entradas por email automáticamente.',
    retornoFallo: 'No se realizó ningún cobro. Podés intentar la compra de nuevo cuando quieras.',
    ordenNro: (o: string) => `Orden #${o}`,
    verMisEntradas: 'Ver mis entradas',
    volverEventos: 'Volver a los eventos',
    irInicio: 'Ir al inicio',
    tusDatos: 'Tus Datos',
    loginRapida: 'Inicia sesión para una compra más rápida',
    iniciarSesion: 'Iniciar Sesión',
    invitadoTitulo: 'Comprás como invitado.',
    invitadoTexto: 'No hace falta crear cuenta. Completá estos datos, pagás y te mandamos el QR al mail. Con ese mismo mail después ves tus entradas en Mis Tickets.',
    yaTengoCuenta: '¿Ya tenés cuenta? Iniciá sesión',
    nombreCompleto: 'Nombre Completo',
    nombrePlaceholder: 'Como figura en tu documento',
    email: 'Email',
    emailPlaceholder: 'tu@email.com',
    dni: 'DNI',
    dniPlaceholder: 'Sin puntos ni espacios',
    telefono: 'Teléfono',
    telefonoPlaceholder: 'Ej: 1155443322',
    preguntasOrganizador: 'Preguntas del organizador',
    elegiUnaOpcion: 'Elegí una opción',
    obligatorio: 'obligatorio',
    faltaResponder: (campo: string) => `Falta responder «${campo}»`,
    codigoPostal: 'Código postal',
    codigoPostalPlaceholder: 'Ej: C1414',
    codigoPostalAyuda: 'Ayuda a que el banco no rechace tu pago por seguridad.',
    siguiente: 'Siguiente: Revisar y Confirmar',
    revisarCompra: 'Revisar Compra',
    datosComprador: 'Datos del Comprador',
    nombreLabel: 'Nombre:',
    emailLabel: 'Email:',
    dniLabel: 'DNI:',
    editar: 'Editar',
    entradasTitulo: 'Entradas',
    volver: 'Volver',
    procesando: 'Procesando...',
    confirmarReserva: 'Confirmar Reserva',
    confirmarCompra: 'Confirmar Compra',
    completaCampos: 'Por favor completa todos los campos',
    emailInvalido: 'Revisá tu email: ahí te mandamos las entradas.',
    compraError: 'No se pudo procesar la compra. Intentá de nuevo.',
    compraError2: 'Error al procesar la compra. Por favor intenta nuevamente.',
    reservaConfirmada: '¡Reserva Confirmada!',
    compraExitosa: '¡Compra Exitosa!',
    entradasGeneradas: (n: number): string => (n === 1 ? 'entrada generada' : 'entradas generadas'),
    descargarEntradas: (n: number) =>
      `Descargar ${n === 1 ? 'mi entrada' : `mis ${n} entradas`} (PDF imprimible)`,
    entradaDe: (i: number, n: number) => `Entrada #${i} de ${n}`,
    titular: 'Titular',
    dniPrefix: (d: string) => `DNI ${d}`,
    copiarCodigo: 'Copiar código',
    descargarPDF: 'Descargar PDF',
    listoTitulo: '¡Listo! Tus entradas están acá 👇',
    listoBajada: (email: string) =>
      `Guardá o descargá el QR y presentalo en la puerta. También te mandamos una copia a ${email}; si no la ves, revisá el spam o descargá las entradas desde acá.`,
    verMisEntradasBtn: 'Ver Mis Entradas',
    seguirExplorando: 'Seguir Explorando',
    compraCompletada: 'Compra Completada',
    finalizarCompra: 'Finalizar Compra',
    cadaUno: 'c/u',
    codigoPlaceholder: 'CÓDIGO',
    aplicar: 'APLICAR',
    descuentoAplicado: 'Descuento aplicado',
    descuentoLinea: (v: string) => `Descuento (${v})`,
    descuentoFijo: 'Fijo',
    cargoPorServicio: 'Cargo por servicio',
    incluyeServicio: 'Incluye el servicio de ENTRÁ y el procesamiento del pago.',
    comisionEntra: 'Comisión ENTRÁ',
    gratisTag: 'Gratis',
    notaSeguridad: 'Tu compra está protegida por ENTRA. Tus datos personales no son compartidos.',
    codigoInvalido: 'Código inválido o no disponible',
    codigoExpirado: 'Este código ha expirado',
    codigoLimite: 'Este código ya alcanzó su límite de usos',
    codigoError: 'Error al validar el código',
    codigoAplicado: '¡Código aplicado con éxito!',
    ticketValido: 'VÁLIDO',
    ticketFecha: 'Fecha',
    ticketLugar: 'Lugar',
  },
  claim: {
    linkInvalido: 'Link inválido',
    noExiste: 'Esta transferencia no existe o el link es inválido.',
    yaReclamado: 'Este ticket ya fue reclamado por alguien más.',
    cancelada: 'La transferencia fue cancelada por el remitente.',
    eventoPaso: 'Este evento ya pasó. No se puede reclamar el ticket.',
    errorCargar: 'Error al cargar la transferencia. Intentá de nuevo.',
    propio: 'No podés reclamar tu propio ticket.',
    enviadoA: (e: string) =>
      `Este ticket fue enviado a ${e}. Iniciá sesión con esa cuenta para reclamarlo.`,
    noSePudo: 'No se pudo reclamar el ticket. Intentá de nuevo.',
    noSePuede: 'No se puede reclamar',
    volverEntra: 'Volver a ENTRÁ',
    reclamadoTitulo: '¡Ticket reclamado!',
    reclamadoBajada: 'Ya es tuyo. Lo vas a ver en tu sección "Mis Tickets".',
    redirigiendo: 'Redirigiendo...',
    teTransfirieron: 'Te transfirieron un ticket',
    alguien: 'Alguien',
    teEnvioSufijo: 'te envió un ticket por ENTRÁ',
    para: 'Para:',
    tipo: 'Tipo:',
    noEsParaVos: 'Este ticket no es para vos',
    noEsParaVosDetalle: (e: string) =>
      `Fue enviado a ${e}. Tenés que cerrar sesión e iniciar con esa cuenta para poder reclamarlo.`,
    iniciaCon: (e: string) => `Iniciá sesión con ${e}`,
    iniciaORegistrate: 'Iniciá sesión o registrate para reclamar',
    sesionPrimero:
      'Para recibir la entrada, iniciá sesión (o registrate) con el mail al que te la mandaron. Después volvés a esta misma página.',
    otraCuenta: (e: string) =>
      `Este link no está a nombre de ${e || 'tu cuenta'}. Si te mandaron la entrada a otro mail, cerrá sesión e iniciá con esa cuenta.`,
    reclamando: 'Reclamando...',
    reclamarGratis: 'Reclamar ticket gratis',
    alReclamar:
      'Al reclamar, el ticket pasa a estar a tu nombre y el QR original del remitente queda invalidado.',
  },
};

// Traducción de VENTA (natural, no literal). Los precios quedan en ARS tal cual.
const en: typeof es = {
  nav: {
    eventos: 'Events',
    productores: 'Organizers',
    ayuda: 'Help',
    cuenta: 'My account',
  },
  footer: {
    eventos: 'Events',
    productores: 'Organizers',
    ayuda: 'Help',
    sobre: 'About Us',
    terminos: 'Terms',
    privacidad: 'Privacy',
    blog: 'Blog',
    vender: 'Sell tickets',
  },
  comun: {
    cargando: 'Loading...',
    gratis: 'Free',
    subtotal: 'Subtotal',
    total: 'Total',
    proximamente: 'COMING SOON',
    lugarPorConfirmar: 'VENUE TBA',
    fechaAConfirmar: 'Date TBA',
    verOtrosEventos: 'See other events',
  },
  perfil: {
    tabTickets: 'My Tickets',
    tabCompras: 'My Orders',
    tabCuenta: 'My Account',
    cerrarSesion: 'Log out',
    ticketsCuenta: (n: number) => (n === 1 ? 'ticket' : 'tickets'),
    comprasCuenta: (n: number) => (n === 1 ? 'order' : 'orders'),
    sinTickets: 'No tickets yet',
    sinTicketsTexto: 'Once you buy tickets, they show up here with their QR code.',
    sinCompras: 'No orders yet',
    sinComprasTexto: 'Your order history will show up here.',
    explorarEventos: 'Browse Events',
    valido: 'Valid',
    usado: 'Used',
    cancelado: 'Cancelled',
    codigo: 'Code',
    tipo: 'Type',
    precioPagado: 'Price paid',
    base: 'Base',
    fecha: 'Date',
    lugar: 'Venue',
    compradoEl: 'Bought on',
    transferPendiente: 'Transfer pending',
    cancelar: 'Cancel',
    descargarEntrada: 'Download ticket (PDF)',
    transferirTicket: 'Transfer ticket',
    cancelarTransferencia: 'Cancel transfer',
    entradasCuenta: (n: number) => (n === 1 ? 'ticket' : 'tickets'),
    subtotalEntradas: 'Tickets subtotal',
    cargosServicio: 'Service and processing fees',
    costoBase: 'Base price each',
    verEvento: 'View event',
  },
  home: {
    kicker: 'Online ticketing to buy and sell event tickets',
    tituloA: 'Tickets for',
    tituloB: 'parties, shows',
    tituloC: 'and live events.',
    enCartelera: 'On Sale',
    loQueViene: 'Coming up.',
    abierto: 'ON SALE',
    agotado: 'SOLD OUT',
    quedan: (n: number) => (n === 1 ? '1 TICKET LEFT' : `${n} TICKETS LEFT`),
    vacioTitulo: 'Soon',
    vacioTexto: 'There are no events on sale right now. New ones are published on this page.',
    organizasKicker: 'Do you organise events?',
    organizasTexto: 'You sell the tickets, each sale goes straight to your Mercado Pago account and you check people in at the door from your phone. Buyers get their ticket by email and do not need to download any app.',
    organizasCta: 'For organisers',
    verEventos: 'See events',
  },
  cartelera: {
    kicker: 'OFFICIAL LISTINGS',
    tituloA: 'Coming ',
    tituloB: 'up.',
    bajada:
      'You can buy without creating an account, you see the total before paying, and the ticket arrives by email with a QR code that is scanned only once at the door.',
    porQueTitulo: 'Why buy on ENTRÁ',
    beneficios: [
      {
        titulo: 'The price',
        desc: 'Before you confirm, you see the ticket price and the service fee separately. The total shown there is what you are charged.',
      },
      {
        titulo: 'The ticket',
        desc: "Each ticket has its own QR code and is scanned only once. If you can't go, you transfer it from your profile and the old code stops working.",
      },
      {
        titulo: 'No account needed',
        desc: 'You can buy as a guest, without verifying your email or creating a password. You pay with Mercado Pago and the QR code arrives by email.',
      },
    ],
    buscarPlaceholder: 'Search by event, artist or venue...',
    categoriaTodos: 'All',
    tabProximos: 'Upcoming',
    tabPasados: 'Past',
    tabTodos: 'All',
    filtrarPorFecha: 'Filter by date',
    errorCargarTitulo: 'Error loading events',
    errorPermisos: 'Permission denied. Check your Firebase Firestore rules.',
    errorCargarDetalle: (m: string) => `We couldn't load the events: ${m}`,
    errorDesconocido: 'unknown error',
    vacioTitulo: 'Your event here?',
    vacioBajada: 'We are opening the listings. If you produce events, publish yours and be one of the first.',
    vacioCta: 'Publish my event',
    sinResultadosTitulo: 'Nothing matched that search',
    sinResultadosBajada: 'Try another name, another category, or browse the full listings.',
    badgeAbierto: 'ON SALE',
    badgeEliminado: 'REMOVED',
    badgeFinalizado: 'ENDED',
    badgeAgotado: 'SOLD OUT',
    badgePendiente: 'PENDING',
    badgeProgramado: 'SCHEDULED',
    badgePausado: 'SALES PAUSED',
    badgePausadoCorto: 'PAUSED',
    badgeQuedan: (n: number) => (n === 1 ? '1 TICKET LEFT' : `${n} TICKETS LEFT`),
    ctaOrganizasTitulo: 'Do you run events?',
    ctaOrganizasBajada:
      'If you sell your tickets on ENTRÁ you receive 100% of the price you set, and the service fee is paid by the buyer.',
    ctaOrganizasBoton: 'I want to sell tickets',
    ctaOrganizasDuda: 'I have a question',
    ctaOrganizasWhatsapp: "Hi! I'd like to sell my events with ENTRÁ",
  },
  evento: {
    noEncontrado: 'Event not found',
    eliminadoTitulo: 'Event unavailable',
    eliminadoBajada: 'This event was removed and is no longer available.',
    rangoFechas: (a: string, b: string) => `From ${a} to ${b}`,
    jornadasCortas: (n: number) => `${n} days`,
    compartir: 'Share',
    linkCopiado: 'Link copied',
    // Mobile purchase bar
    desde: 'From',
    comprar: 'Buy',
    reservar: 'Reserve',
    entradasElegidas: (n: number) => `${n} ${n === 1 ? 'ticket' : 'tickets'}`,
    elegiEntradas: 'Pick your tickets',
    agregarCalendario: 'Add to calendar',
    sobreEvento: 'About this event',
    jornadasTitulo: (n: number) => `Schedule (${n} days)`,
    horaRango: (a: string, b?: string) => `${a}${b ? ` to ${b}` : ''}`,
    ubicacion: 'Location',
    verMaps: 'Open in Google Maps',
    canceladoTitulo: 'Event cancelled',
    canceladoBajada:
      'The organizer cancelled this event. If you had a ticket, we sent you an email with the details.',
    finalizadoTitulo: 'Event ended',
    finalizadoBajada: 'This event already took place and ticket sales are closed.',
    pausadoTitulo: 'Sales paused',
    pausadoBajada:
      'The organizer has temporarily paused ticket sales. Check back in a little while.',
    soldOutTitulo: 'SOLD OUT',
    soldOutBajada: 'Every available ticket in every release has been sold. See you inside!',
    verCartelera: 'Browse events',
    reservaTuLugar: 'RESERVE YOUR SPOT',
    entradas: 'TICKETS',
    elegiDias: 'Pick your days',
    diaN: (n: number) => `Day ${n}`,
    reservasSoloDias: "You only reserve the days you'll attend.",
    pagasSoloDias: 'You only pay for the days you pick.',
    estadoAbierto: 'ON SALE',
    estadoAgotado: 'SOLD OUT',
    estadoFinalizado: 'ENDED',
    estadoProximaTanda: 'NEXT RELEASE',
    estadoQuedan: (n: number) => `${n} LEFT`,
    cargoServicio: 'Service fee',
    costoProcesador: 'Payment processing',
    reserva: 'Reservation',
    totalFinal: 'Final Total',
    entradasCount: (n: number) => (n === 1 ? 'ticket' : 'tickets'),
    diasCount: (n: number) => `${n} day${n === 1 ? '' : 's'}`,
    elegiUnDia: 'Pick at least one day above',
    botonReservar: 'RESERVE',
    botonComprar: 'GET TICKETS',
    notaReserva: 'Your ticket arrives by email with its QR code. You do not need to create an account or download any app.',
    notaCompra: 'Payment is processed by Mercado Pago and your ticket arrives by email with its QR code. You do not need to create an account or download any app.',
    shareTexto: (t: string) => `${t}. Get your tickets on ENTRÁ`,
    icsDescripcion: 'Event on ENTRÁ',
    icsArchivo: 'event',
  },
  checkout: {
    pagoConfirmado: 'Payment confirmed!',
    pagoEnProceso: 'Payment in progress',
    pagoNoCompletado: "The payment didn't go through",
    retornoOk:
      "We're generating your tickets. We'll email them to you and they'll be available in your profile. It may take a few seconds to show up.",
    retornoPendiente:
      "MercadoPago is still processing the payment. Once it's approved, we'll email you your tickets automatically.",
    retornoFallo: 'You were not charged. You can try the purchase again whenever you like.',
    ordenNro: (o: string) => `Order #${o}`,
    verMisEntradas: 'View my tickets',
    volverEventos: 'Back to events',
    irInicio: 'Go to home',
    tusDatos: 'Your Details',
    loginRapida: 'Log in for a faster checkout',
    iniciarSesion: 'Log In',
    invitadoTitulo: 'You are checking out as a guest.',
    invitadoTexto: 'No account needed. Fill in these details, pay, and we email you the QR code. Later you can see your tickets with that same email under My Tickets.',
    yaTengoCuenta: 'Already have an account? Log in',
    nombreCompleto: 'Full Name',
    nombrePlaceholder: 'As it appears on your ID',
    email: 'Email',
    emailPlaceholder: 'you@email.com',
    dni: 'ID / Passport',
    dniPlaceholder: 'No dots or spaces',
    codigoPostal: 'Postal code',
    codigoPostalPlaceholder: 'e.g. C1414',
    codigoPostalAyuda: 'Helps your bank not reject the payment for security reasons.',
    telefono: 'Phone',
    telefonoPlaceholder: 'e.g. +54 11 5544 3322',
    preguntasOrganizador: 'Questions from the organizer',
    elegiUnaOpcion: 'Choose an option',
    obligatorio: 'required',
    faltaResponder: (campo: string) => `Please answer «${campo}»`,
    siguiente: 'Next: Review & Confirm',
    revisarCompra: 'Review Your Order',
    datosComprador: 'Buyer Details',
    nombreLabel: 'Name:',
    emailLabel: 'Email:',
    dniLabel: 'ID:',
    editar: 'Edit',
    entradasTitulo: 'Tickets',
    volver: 'Back',
    procesando: 'Processing...',
    confirmarReserva: 'Confirm Reservation',
    confirmarCompra: 'Confirm Purchase',
    completaCampos: 'Please fill in all the fields',
    emailInvalido: 'Check your email address: that is where we send the tickets.',
    compraError: "We couldn't process your purchase. Please try again.",
    compraError2: 'Something went wrong processing your purchase. Please try again.',
    reservaConfirmada: 'Reservation Confirmed!',
    compraExitosa: 'Purchase Complete!',
    entradasGeneradas: (n: number) => (n === 1 ? 'ticket issued' : 'tickets issued'),
    descargarEntradas: (n: number) =>
      `Download ${n === 1 ? 'my ticket' : `my ${n} tickets`} (printable PDF)`,
    entradaDe: (i: number, n: number) => `Ticket #${i} of ${n}`,
    titular: 'Ticket Holder',
    dniPrefix: (d: string) => `ID ${d}`,
    copiarCodigo: 'Copy code',
    descargarPDF: 'Download PDF',
    listoTitulo: 'Done! Your tickets are right here 👇',
    listoBajada: (email: string) =>
      `Save or download the QR code and show it at the door. We also sent a copy to ${email}; if you don't see it, check your spam folder or download your tickets from here.`,
    verMisEntradasBtn: 'View My Tickets',
    seguirExplorando: 'Keep Exploring',
    compraCompletada: 'Order Complete',
    finalizarCompra: 'Checkout',
    cadaUno: 'each',
    codigoPlaceholder: 'CODE',
    aplicar: 'APPLY',
    descuentoAplicado: 'Discount applied',
    descuentoLinea: (v: string) => `Discount (${v})`,
    descuentoFijo: 'Fixed',
    cargoPorServicio: 'Service fee',
    incluyeServicio: 'Covers the ENTRÁ service and payment processing.',
    comisionEntra: 'ENTRÁ fee',
    gratisTag: 'Free',
    notaSeguridad: 'Your purchase is protected by ENTRÁ. Your personal data is never shared.',
    codigoInvalido: 'Invalid or unavailable code',
    codigoExpirado: 'This code has expired',
    codigoLimite: 'This code has reached its usage limit',
    codigoError: "Couldn't validate the code",
    codigoAplicado: 'Code applied!',
    ticketValido: 'VALID',
    ticketFecha: 'Date',
    ticketLugar: 'Venue',
  },
  claim: {
    linkInvalido: 'Invalid link',
    noExiste: "This transfer doesn't exist or the link is invalid.",
    yaReclamado: 'This ticket was already claimed by someone else.',
    cancelada: 'The transfer was cancelled by the sender.',
    eventoPaso: 'This event already took place. The ticket can no longer be claimed.',
    errorCargar: "We couldn't load the transfer. Please try again.",
    propio: "You can't claim your own ticket.",
    enviadoA: (e: string) => `This ticket was sent to ${e}. Log in with that account to claim it.`,
    noSePudo: "We couldn't claim the ticket. Please try again.",
    noSePuede: "This ticket can't be claimed",
    volverEntra: 'Back to ENTRÁ',
    reclamadoTitulo: 'Ticket claimed!',
    reclamadoBajada: 'It\'s yours. You\'ll find it under "My Tickets".',
    redirigiendo: 'Redirecting...',
    teTransfirieron: "You've been sent a ticket",
    alguien: 'Someone',
    teEnvioSufijo: 'sent you a ticket via ENTRÁ',
    para: 'For:',
    tipo: 'Type:',
    noEsParaVos: "This ticket isn't for you",
    noEsParaVosDetalle: (e: string) =>
      `It was sent to ${e}. Sign out and log in with that account to claim it.`,
    iniciaCon: (e: string) => `Log in as ${e}`,
    iniciaORegistrate: 'Log in or sign up to claim it',
    sesionPrimero:
      'To receive the ticket, log in (or sign up) with the email it was sent to. Then come back to this same page.',
    otraCuenta: (e: string) =>
      `This link isn't for ${e || 'your account'}. If the ticket was sent to another email, log out and log in with that account.`,
    reclamando: 'Claiming...',
    reclamarGratis: 'Claim your ticket, free',
    alReclamar:
      "Once claimed, the ticket is in your name and the sender's original QR code is invalidated.",
  },
};

/** Los textos del idioma pedido (o del detectado, si no se pasa ninguno). */
export function textos(l: Lang = idiomaActual) {
  return l === 'en' ? en : es;
}
