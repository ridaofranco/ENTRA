// ============================================================================
// AVISO DE CARRITO: la lógica sin base de datos (se prueba con datos simulados)
// ============================================================================
// Todo lo que decide A QUIÉN se le escribe vive acá, en funciones puras, para
// poder probarlo con `npx tsx --test scripts/carrito.test.ts` sin tocar
// Firestore. La parte que lee y escribe la base está en api/_cron-carrito.ts.
//
// REGLAS (las importantes):
// 1. Apagado por defecto. Solo manda si AVISO_CARRITO vale exactamente «on» o
//    «prueba». En «prueba» TODOS los mails van a AVISO_CARRITO_PRUEBA_A y no se
//    marca ninguna orden como avisada: a un comprador real no le llega nada.
// 2. Sin secreto para firmar el link de baja, no se manda nada.
// 3. Solo órdenes 'pending' de MercadoPago a las que nunca les llegó un estado
//    de pago. Si MercadoPago informó algo (rechazado, en proceso, pendiente de
//    pago en efectivo), no se toca: el rechazo ya tiene su propio mail
//    (_payment-failed.ts) y el pendiente se puede acreditar solo.
// 4. Entre 3 y 24 horas después de creada la orden. Antes es apurar a alguien
//    que capaz está pagando; después ya no sirve.
// 5. Un mail por persona y por evento, una sola vez en la vida de esa compra.
//    Si la persona ya compró ese evento, o empezó otra compra hace poco, no.
// 6. El evento tiene que seguir a la venta, por venir y con entradas.
// 7. Quien se dio de baja no recibe nunca más un aviso de carrito.

import { createHash, createHmac, timingSafeEqual } from 'crypto';

export const DEMORA_MS = 3 * 60 * 60 * 1000;
export const VENTANA_MS = 24 * 60 * 60 * 1000;
export const MAX_MAILS_POR_CORRIDA = 20;
export const UMBRAL_POCAS = 10; // el mismo que src/lib/stock.ts

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export type Modo = 'off' | 'prueba' | 'on';

export type Config = {
  modo: Modo;
  /** Por qué quedó apagado, para el log de la corrida. */
  motivo?: string;
  pruebaA?: string;
  secreto?: string;
};

export function leerConfig(env: Record<string, string | undefined>): Config {
  const crudo = String(env.AVISO_CARRITO || 'off').trim().toLowerCase();
  const secreto = env.AVISO_CARRITO_SECRETO || env.INTERNAL_API_SECRET || '';
  if (crudo !== 'on' && crudo !== 'prueba') return { modo: 'off', motivo: 'AVISO_CARRITO apagado' };
  if (!secreto) return { modo: 'off', motivo: 'falta el secreto para firmar la baja' };
  if (crudo === 'prueba') {
    const a = String(env.AVISO_CARRITO_PRUEBA_A || '').trim().toLowerCase();
    if (!EMAIL_RE.test(a)) return { modo: 'off', motivo: 'modo prueba sin AVISO_CARRITO_PRUEBA_A válido' };
    return { modo: 'prueba', pruebaA: a, secreto };
  }
  return { modo: 'on', secreto };
}

export function aMillis(v: any): number {
  if (!v) return 0;
  if (typeof v?.toMillis === 'function') return v.toMillis();
  if (typeof v?.toDate === 'function') return v.toDate().getTime();
  if (typeof v?.seconds === 'number') return v.seconds * 1000;
  if (typeof v?._seconds === 'number') return v._seconds * 1000;
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? t : 0;
}

export const normalizarMail = (m: unknown): string => String(m ?? '').trim().toLowerCase();

// ── Baja ────────────────────────────────────────────────────────────────────
// El documento de baja se guarda por hash del mail (avisos_baja/<hash>), así la
// colección no es una lista de direcciones legible.
export function claveBaja(email: string): string {
  return createHash('sha256').update(normalizarMail(email)).digest('hex');
}

function b64url(s: string): string {
  return Buffer.from(s, 'utf8').toString('base64url');
}

export function firmaBaja(email: string, secreto: string): string {
  return createHmac('sha256', secreto).update(`baja-carrito:${normalizarMail(email)}`).digest('base64url').slice(0, 32);
}

export function linkBaja(base: string, email: string, secreto: string): string {
  return `${base}/baja-avisos?e=${b64url(normalizarMail(email))}&t=${firmaBaja(email, secreto)}`;
}

/** Devuelve el mail si el link es auténtico; null si alguien lo armó a mano. */
export function verificarBaja(e: unknown, t: unknown, secreto: string): string | null {
  if (typeof e !== 'string' || typeof t !== 'string' || !secreto) return null;
  let email = '';
  try { email = normalizarMail(Buffer.from(e, 'base64url').toString('utf8')); } catch { return null; }
  if (!EMAIL_RE.test(email)) return null;
  const esperada = Buffer.from(firmaBaja(email, secreto));
  const recibida = Buffer.from(t);
  if (esperada.length !== recibida.length || !timingSafeEqual(esperada, recibida)) return null;
  return email;
}

// ── Qué órdenes cuentan ─────────────────────────────────────────────────────
export type Orden = { id: string; data: any };

export type Grupo = {
  email: string;
  eventId: string;
  nombre: string;
  orderIds: string[];
  /** La orden más nueva del grupo, para la regla de «empezó otra hace poco». */
  ultimaCreada: number;
};

export function ordenCandidata(o: Orden, ahora: number): boolean {
  const d = o.data || {};
  if (d.status !== 'pending') return false;
  if (d.paymentMethod && d.paymentMethod !== 'mercadopago') return false;
  if (!(Number(d.total) > 0)) return false;
  // Cualquier noticia de MercadoPago saca la orden del aviso (regla 3).
  if (d.paymentStatus || d.mpPaymentId || d.paymentFailedEmailAt) return false;
  if (d.carritoAvisoAt || d.carritoAvisoEstado) return false;
  if (!d.eventId || !EMAIL_RE.test(normalizarMail(d.buyerEmail))) return false;
  const creada = aMillis(d.createdAt);
  if (!creada) return false;
  const edad = ahora - creada;
  return edad >= DEMORA_MS && edad <= VENTANA_MS;
}

/** Agrupa por persona y evento: dos intentos de la misma compra son UN aviso. */
export function agrupar(ordenes: Orden[], ahora: number): Grupo[] {
  const grupos = new Map<string, Grupo>();
  for (const o of ordenes) {
    if (!ordenCandidata(o, ahora)) continue;
    const email = normalizarMail(o.data.buyerEmail);
    const eventId = String(o.data.eventId);
    const clave = `${email}|${eventId}`;
    const creada = aMillis(o.data.createdAt);
    const g = grupos.get(clave);
    if (g) {
      g.orderIds.push(o.id);
      g.ultimaCreada = Math.max(g.ultimaCreada, creada);
    } else {
      grupos.set(clave, { email, eventId, nombre: String(o.data.buyerName || ''), orderIds: [o.id], ultimaCreada: creada });
    }
  }
  return [...grupos.values()];
}

/**
 * Con TODAS las órdenes de ese mail a la vista: ¿hay algo que diga que no hay
 * que escribirle? Devuelve el motivo, o null si se puede avisar.
 */
export function motivoParaNoAvisar(g: Grupo, ordenesDelMail: Orden[], ahora: number): string | null {
  for (const o of ordenesDelMail) {
    const d = o.data || {};
    if (String(d.eventId) !== g.eventId) continue;
    if (['confirmed', 'paid', 'approved', 'needs_attention'].includes(String(d.status))) return 'ya compró';
    if (d.carritoAvisoAt) return 'ya se le avisó';
    if (d.paymentStatus || d.mpPaymentId) return 'MercadoPago informó un pago';
    const creada = aMillis(d.createdAt);
    if (creada && ahora - creada < DEMORA_MS) return 'empezó otra compra hace poco';
  }
  return null;
}

// ── El evento ───────────────────────────────────────────────────────────────
const PALABRAS_ANTICIPADA = ['preventa', 'pre venta', 'pre-venta', 'early', 'promo', 'anticipada', 'lote'];
const esAnticipada = (tk: any) =>
  Boolean(tk?.isEarlyBird) || PALABRAS_ANTICIPADA.some((p) => String(tk?.type || '').toLowerCase().includes(p));

/** Las tandas a la venta ahora (mismo criterio que la página del evento). */
export function tandasALaVenta(ev: any): any[] {
  const tandas: any[] = Array.isArray(ev?.tickets) ? ev.tickets : [];
  const hayAnticipadas = tandas.some(esAnticipada);
  return tandas.filter((tk) => (ev?.officialSaleLaunched ? !esAnticipada(tk) : esAnticipada(tk) || !hayAnticipadas));
}

export function totalALaVenta(ev: any): number {
  return tandasALaVenta(ev).reduce((s, tk) => {
    const n = Number(tk?.available);
    return s + (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
  }, 0);
}

/** La última jornada del evento (los de varios días guardan en `date` la primera). */
function finDelEvento(ev: any): number {
  const dias: any[] = Array.isArray(ev?.days) ? ev.days : [];
  const fechas = [aMillis(ev?.date), ...dias.map((d) => aMillis(d?.date))].filter(Boolean);
  return fechas.length ? Math.max(...fechas) : 0;
}

export function motivoEventoNoSirve(ev: any, ahora: number): string | null {
  if (!ev) return 'el evento no existe';
  if (!['active', 'published'].includes(String(ev.status || 'active'))) return 'el evento no está a la venta';
  // Los eventos ocultos (solo por link) sí: la persona llegó con ese link.
  if (!ev.isDateTBD) {
    const fin = finDelEvento(ev);
    if (fin && fin < ahora) return 'el evento ya pasó';
  }
  if (totalALaVenta(ev) <= 0) return 'sin entradas a la venta';
  return null;
}

/** «Quedan N» para el mail, solo si el número real es chico. */
export function quedanParaMail(ev: any): number | null {
  const n = totalALaVenta(ev);
  return n > 0 && n <= UMBRAL_POCAS ? n : null;
}

export function linkCompra(base: string, eventId: string): string {
  return `${base}/evento/${encodeURIComponent(eventId)}?utm_source=entra&utm_medium=email&utm_campaign=carrito`;
}
