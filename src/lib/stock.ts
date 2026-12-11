// ============================================================================
// «QUEDAN POCAS»: el aviso de stock, con el número real
// ============================================================================
// Antes había dos criterios distintos y ninguno mostraba el número: la página
// del evento decía «ÚLTIMOS ACCESOS» con menos de 10, la portada con menos de 10
// sumando TODOS los tipos y la cartelera «ÚLTIMAS ENTRADAS» con 15 o menos,
// también sumando todo. Sumar todo contaba tandas que no están a la venta (la
// preventa que ya cerró, la general que todavía no abrió), así que el cartel
// podía decir «últimas» por una tanda que nadie puede comprar.
//
// Ahora hay una sola regla y vive acá:
//   - solo cuentan las tandas que están a la venta en este momento;
//   - el aviso aparece cuando a una tanda le quedan UMBRAL_POCAS o menos;
//   - el aviso dice cuántas quedan, con el número que está en Firestore
//     (`available`, que baja recién cuando el pago se confirma).
// Nunca se inventa urgencia: si no hay un número real chico, no hay aviso.

export const UMBRAL_POCAS = 10;

export type TandaStock = { type: string; available?: number | null; isEarlyBird?: boolean };
type EventoStock = { tickets?: TandaStock[] | null; officialSaleLaunched?: boolean };

const PALABRAS_ANTICIPADA = ['preventa', 'pre venta', 'pre-venta', 'early', 'promo', 'anticipada', 'lote'];

/** Preventa, early bird, promo o lote: las tandas que se cierran al abrir la venta general. */
export function esTandaAnticipada(tk: TandaStock): boolean {
  const t = String(tk?.type || '').toLowerCase();
  return Boolean(tk?.isEarlyBird) || PALABRAS_ANTICIPADA.some((p) => t.includes(p));
}

/**
 * Si la tanda se puede comprar ahora (mismo criterio que la página del evento):
 * con la venta general lanzada se ven las tandas comunes; antes, se ven las
 * anticipadas, o todas si el evento no tiene ninguna anticipada.
 */
export function tandaALaVenta(evento: EventoStock, tk: TandaStock): boolean {
  const tandas = Array.isArray(evento?.tickets) ? evento.tickets : [];
  const anticipada = esTandaAnticipada(tk);
  if (evento?.officialSaleLaunched) return !anticipada;
  const hayAnticipadas = tandas.some(esTandaAnticipada);
  return anticipada || !hayAnticipadas;
}

export function disponibles(tk: TandaStock): number {
  const n = Number(tk?.available);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** Cuántas quedan si son pocas (1 a UMBRAL_POCAS); null si no corresponde avisar. */
export function quedanPocas(tk: TandaStock): number | null {
  const n = disponibles(tk);
  return n > 0 && n <= UMBRAL_POCAS ? n : null;
}

/**
 * Para la tarjeta de la cartelera y de la portada: el número que se muestra es
 * el TOTAL de lo que está a la venta, y solo si ese total ya es chico. Si una
 * tanda tiene 3 pero otra tiene 200, no se avisa nada: quien entra encuentra
 * entrada igual.
 */
export function quedanPocasEvento(evento: EventoStock): number | null {
  const tandas = (Array.isArray(evento?.tickets) ? evento.tickets : []).filter((tk) => tandaALaVenta(evento, tk));
  if (tandas.length === 0) return null;
  const total = tandas.reduce((s, tk) => s + disponibles(tk), 0);
  return total > 0 && total <= UMBRAL_POCAS ? total : null;
}
