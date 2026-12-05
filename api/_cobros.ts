// ============================================================================
// MI PLATA · cuánto vendió cada productor, dónde está esa plata y cómo la retira
// ============================================================================
// ══ POR QUÉ EXISTE ══
// Franco quiere que ENTRÁ cobre en cualquier parte del mundo y que al productor
// "le llegue a su cuenta dentro de la plataforma y lo retire como quiera"
// (pesos, dólares o cripto). Eso necesita, antes que cualquier pasarela nueva,
// un SALDO por productor dentro de ENTRÁ. Este archivo es ese saldo.
//
// Y no es solo para el futuro: HOY, cuando un productor no conectó su
// MercadoPago, la venta entra a la cuenta de ENTRÁ (ver api/create-payment.ts,
// `marketplace: false`) y ENTRÁ le queda debiendo esa plata. Hasta acá eso no se
// veía en ningún lado.
//
// ══ LAS CUENTAS ══
// Lo del productor es `subtotal - discountAmount` de cada orden confirmada: la
// comisión de ENTRÁ y el costo del procesador los paga el comprador encima
// (api/create-payment.ts, paso 4). Las órdenes devueltas no suman, y tampoco las
// que no tienen un pago real de MercadoPago (reservas gratuitas y pruebas viejas).
//   · marketplace: true  → MercadoPago ya se lo pagó directo al productor.
//                           Se muestra, pero NO es saldo en ENTRÁ.
//   · marketplace: false → lo cobró ENTRÁ. Es saldo. Queda RETENIDO hasta
//                           DIAS_RETENCION días después de que termina el evento
//                           (si el evento se cancela, la plata tiene que estar
//                           para devolver) y después pasa a DISPONIBLE.
//   · disponible para retirar = disponible - retiros pedidos o pagados.
//
// ══ QUÉ NO HACE ══
// No mueve plata. Un retiro es un PEDIDO: avisa a ENTRÁ por Telegram/mail con
// los datos para transferir, y un admin lo marca pagado a mano cuando
// transfirió. Cuando haya pasarela con payouts por API (dLocal, Airwallex,
// NOWPayments), el pago automático se engancha en `marcarRetiro`.
//
// ══ DÓNDE SE GUARDA ══
// `payout_settings/{uid}` (datos para cobrar) y `payout_requests/{id}` (retiros).
// Solo los toca el backend con el Admin SDK: las reglas de Firestore niegan todo
// lo que no está declarado, así que un navegador no puede ni leerlas ni
// escribirlas. Por eso no hizo falta tocar firestore.rules.
//
// Va adentro de /api/organizador porque el proyecto está en el tope de 12
// funciones del plan Hobby de Vercel: no entra un endpoint más.

import { Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from './_lib/firebaseAdmin.js';
import type { UsuarioPanel } from './_lib/auth-panel.js';
import { esAdmin } from './_lib/auth-panel.js';
import { alerta } from './_alerta.js';
import { deliver } from './_mailer.js';

const CASILLA_RESPALDO = process.env.ADMIN_FALLBACK_EMAIL || 'tuticket@entratickets.com';

/** Días después del fin del evento en que la plata cobrada por ENTRÁ sigue retenida. */
export const DIAS_RETENCION = 3;
/** Retiro mínimo, para no transferir de a $500. */
export const RETIRO_MINIMO = 10_000;

const DIA_MS = 86_400_000;

export type MetodoCobro = 'ars' | 'usd' | 'cripto';

export interface DatosCobro {
  metodo: MetodoCobro;
  titular: string;
  cuit: string;
  /** ars/usd: CBU, CVU o alias. */
  cbuAlias?: string;
  banco?: string;
  /** cripto: red (TRC20, ERC20, Polygon…) y dirección USDT/USDC. */
  red?: string;
  direccion?: string;
}

// ─── utilidades ────────────────────────────────────────────────────────────

function txt(v: unknown, max = 120): string {
  return String(v ?? '').trim().replace(/[<>]/g, '').slice(0, max);
}

function aMs(v: any): number | null {
  if (!v) return null;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v._seconds === 'number') return v._seconds * 1000;
  if (typeof v.seconds === 'number') return v.seconds * 1000;
  const d = new Date(v);
  return Number.isFinite(d.getTime()) ? d.getTime() : null;
}

/** Cuándo termina el evento: endDate, último día de un multidía, o la fecha. */
function finDelEvento(ev: any): number | null {
  const fin = aMs(ev?.endDate);
  if (fin) return fin;
  if (Array.isArray(ev?.days) && ev.days.length) {
    const ult = aMs(ev.days[ev.days.length - 1]?.date);
    if (ult) return ult;
  }
  return aMs(ev?.date);
}

/**
 * Lo que le corresponde al productor de una orden.
 *
 * Solo cuenta la orden que tiene un pago real de MercadoPago (`mpPaymentId`, que
 * escribe api/_emitir-entradas.ts al confirmar el cobro). En la base quedan
 * órdenes viejas de prueba, de antes de que existiera el cobro real, que figuran
 * confirmadas con paymentMethod 'pending' o 'demo' y nunca tuvieron plata
 * detrás: si sumaran, un productor vería saldo para retirar que nadie cobró.
 */
function netoOrden(o: any): number {
  if (!o?.mpPaymentId) return 0;
  const sub = Number(o?.subtotal) || 0;
  const desc = Number(o?.discountAmount) || 0;
  return Math.max(0, Math.round(sub - desc));
}

/** Para mostrar en pantalla sin exponer el dato entero. */
function enmascarar(v?: string): string {
  const s = String(v || '');
  if (s.length <= 6) return s;
  return `${s.slice(0, 3)}…${s.slice(-4)}`;
}

function validarDatos(raw: any): { ok: true; datos: DatosCobro } | { ok: false; error: string } {
  const metodo = txt(raw?.metodo, 10) as MetodoCobro;
  if (!['ars', 'usd', 'cripto'].includes(metodo)) return { ok: false, error: 'Elegí cómo querés cobrar.' };
  const titular = txt(raw?.titular, 100);
  const cuit = txt(raw?.cuit, 20).replace(/[^\dA-Za-z-]/g, '');
  if (titular.length < 3) return { ok: false, error: 'Falta el nombre del titular.' };
  if (cuit.length < 6) return { ok: false, error: 'Falta el CUIT, CUIL o documento del titular.' };

  if (metodo === 'cripto') {
    const red = txt(raw?.red, 20);
    const direccion = txt(raw?.direccion, 120).replace(/\s/g, '');
    if (!red) return { ok: false, error: 'Elegí la red de la billetera.' };
    if (direccion.length < 20) return { ok: false, error: 'La dirección de la billetera no parece válida.' };
    return { ok: true, datos: { metodo, titular, cuit, red, direccion } };
  }

  const cbuAlias = txt(raw?.cbuAlias, 60).replace(/\s/g, '');
  const esNumero = /^\d+$/.test(cbuAlias);
  if (esNumero && cbuAlias.length !== 22) return { ok: false, error: 'El CBU o CVU tiene que tener 22 números.' };
  if (!esNumero && !/^[A-Za-z0-9.\-]{6,20}$/.test(cbuAlias)) {
    return { ok: false, error: 'Poné un CBU/CVU de 22 números o un alias válido.' };
  }
  return { ok: true, datos: { metodo, titular, cuit, cbuAlias, banco: txt(raw?.banco, 60) } };
}

// ─── el resumen ────────────────────────────────────────────────────────────

export interface ResumenEvento {
  eventId: string;
  titulo: string;
  fin: number | null;
  entradas: number;
  enMercadoPago: number;
  cobradoPorEntra: number;
  liberaEl: number | null;
  disponible: boolean;
}

async function calcular(organizerId: string) {
  const db = getAdminDb();
  const evSnap = await db.collection('events').where('organizerId', '==', organizerId).get();
  const eventos = new Map<string, any>();
  evSnap.docs.forEach((d) => eventos.set(d.id, d.data()));

  const ids = [...eventos.keys()];
  const ordenes: any[] = [];
  // `in` acepta hasta 30 valores por consulta. El estado se filtra en memoria
  // para no depender de un índice compuesto.
  for (let i = 0; i < ids.length; i += 30) {
    const snap = await db.collection('orders').where('eventId', 'in', ids.slice(i, i + 30)).get();
    snap.docs.forEach((d) => {
      const o = d.data();
      if (o.status === 'confirmed') ordenes.push(o);
    });
  }

  const ahora = Date.now();
  const porEvento = new Map<string, ResumenEvento>();
  for (const o of ordenes) {
    const ev = eventos.get(o.eventId) || {};
    let r = porEvento.get(o.eventId);
    if (!r) {
      const fin = finDelEvento(ev);
      const liberaEl = fin ? fin + DIAS_RETENCION * DIA_MS : null;
      r = {
        eventId: o.eventId,
        titulo: String(ev.title || o.eventTitle || 'Evento'),
        fin,
        entradas: 0,
        enMercadoPago: 0,
        cobradoPorEntra: 0,
        liberaEl,
        // Evento cancelado: la plata queda retenida para devolver, sin fecha.
        disponible: ev.status !== 'cancelled' && !!liberaEl && liberaEl <= ahora,
      };
      porEvento.set(o.eventId, r);
    }
    const neto = netoOrden(o);
    const cant = Array.isArray(o.items)
      ? o.items.reduce((s: number, it: any) => s + (Number(it?.quantity) || 0), 0)
      : 0;
    r.entradas += cant;
    if (o.marketplace === true) r.enMercadoPago += neto;
    else r.cobradoPorEntra += neto;
  }

  const lista = [...porEvento.values()].sort((a, b) => (b.fin || 0) - (a.fin || 0));
  const enMercadoPago = lista.reduce((s, e) => s + e.enMercadoPago, 0);
  const cobradoPorEntra = lista.reduce((s, e) => s + e.cobradoPorEntra, 0);
  const liberado = lista.filter((e) => e.disponible).reduce((s, e) => s + e.cobradoPorEntra, 0);

  const retSnap = await db.collection('payout_requests').where('organizerId', '==', organizerId).get();
  const retiros = retSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as any) }))
    .sort((a, b) => (aMs(b.createdAt) || 0) - (aMs(a.createdAt) || 0));
  const pedido = retiros.filter((r) => r.status === 'pedido').reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const pagado = retiros.filter((r) => r.status === 'pagado').reduce((s, r) => s + (Number(r.amount) || 0), 0);

  return {
    eventos: lista,
    retiros,
    totales: {
      enMercadoPago,
      cobradoPorEntra,
      retenido: cobradoPorEntra - liberado,
      pedido,
      pagado,
      disponible: Math.max(0, liberado - pedido - pagado),
    },
  };
}

// ─── acciones ──────────────────────────────────────────────────────────────

type Resp = { status: number; body: any };

/** Resumen de "Mi plata" del usuario logueado (o de otro productor, si es admin). */
export async function resumen(u: UsuarioPanel, body: any): Promise<Resp> {
  const organizerId = esAdmin(u) && body?.organizerId ? txt(body.organizerId, 60) : u.uid;
  const db = getAdminDb();
  const [calc, datosSnap, mpSnap] = await Promise.all([
    calcular(organizerId),
    db.collection('payout_settings').doc(organizerId).get(),
    db.collection('mp_connections').doc(organizerId).get(),
  ]);
  const d = datosSnap.exists ? ((datosSnap.data() as any)?.datos as DatosCobro | undefined) : undefined;

  return {
    status: 200,
    body: {
      ...calc,
      retiros: calc.retiros.map((r: any) => ({
        id: r.id,
        amount: r.amount,
        status: r.status,
        metodo: r.datos?.metodo || null,
        createdAt: aMs(r.createdAt),
        resueltoAt: aMs(r.resueltoAt),
        nota: r.nota || '',
      })),
      mpConectado: mpSnap.exists && (mpSnap.data() as any)?.connected === true,
      datosCobro: d
        ? {
            metodo: d.metodo,
            titular: d.titular,
            cuit: enmascarar(d.cuit),
            destino: enmascarar(d.metodo === 'cripto' ? d.direccion : d.cbuAlias),
            banco: d.banco || '',
            red: d.red || '',
          }
        : null,
      reglas: { diasRetencion: DIAS_RETENCION, retiroMinimo: RETIRO_MINIMO },
    },
  };
}

/** Guarda cómo quiere cobrar el productor. */
export async function guardarDatos(u: UsuarioPanel, body: any): Promise<Resp> {
  const v = validarDatos(body?.datos);
  if (v.ok === false) return { status: 400, body: { error: v.error } };
  await getAdminDb().collection('payout_settings').doc(u.uid).set(
    { organizerId: u.uid, email: u.email, datos: v.datos, actualizadoAt: Timestamp.now() },
    { merge: true },
  );
  return { status: 200, body: { ok: true } };
}

/** El productor pide retirar su saldo disponible (todo o una parte). */
export async function pedirRetiro(u: UsuarioPanel, body: any): Promise<Resp> {
  const db = getAdminDb();
  const settingsRef = db.collection('payout_settings').doc(u.uid);
  const settingsSnap = await settingsRef.get();
  const datos = settingsSnap.exists ? ((settingsSnap.data() as any)?.datos as DatosCobro | undefined) : undefined;
  if (!datos) return { status: 400, body: { error: 'Primero cargá a dónde querés cobrar.' } };

  // Dos clics seguidos no pueden pedir dos veces el mismo saldo. El cálculo se
  // rehace acá, y el documento de datos del productor funciona como candado:
  // la transacción lo lee y lo escribe, así que dos pedidos en paralelo se
  // serializan y el segundo ya ve el primero.
  const { totales } = await calcular(u.uid);
  const pedidoMonto = body?.monto ? Math.round(Number(body.monto)) : totales.disponible;
  if (!(pedidoMonto > 0)) return { status: 400, body: { error: 'No tenés saldo disponible para retirar.' } };
  if (pedidoMonto < RETIRO_MINIMO && pedidoMonto !== totales.disponible) {
    return { status: 400, body: { error: `El retiro mínimo es de $${RETIRO_MINIMO.toLocaleString('es-AR')}.` } };
  }

  let nuevoId = '';
  try {
    await db.runTransaction(async (tx) => {
      const lock = await tx.get(settingsRef);
      const retSnap = await tx.get(db.collection('payout_requests').where('organizerId', '==', u.uid));
      const comprometido = retSnap.docs
        .map((d) => d.data() as any)
        .filter((r) => r.status === 'pedido' || r.status === 'pagado')
        .reduce((s, r) => s + (Number(r.amount) || 0), 0);
      const liberado = totales.disponible + totales.pedido + totales.pagado;
      const libre = liberado - comprometido;
      if (pedidoMonto > libre) throw new Error('saldo_insuficiente');

      const ref = db.collection('payout_requests').doc();
      nuevoId = ref.id;
      tx.set(ref, {
        organizerId: u.uid,
        organizerEmail: u.email,
        amount: pedidoMonto,
        currency: 'ARS',
        datos,
        status: 'pedido',
        createdAt: Timestamp.now(),
      });
      tx.set(lock.ref, { ultimoRetiroAt: Timestamp.now() }, { merge: true });
    });
  } catch (e: any) {
    if (e?.message === 'saldo_insuficiente') {
      return { status: 409, body: { error: 'El saldo cambió. Actualizá la pantalla y probá de nuevo.' } };
    }
    throw e;
  }

  const destino =
    datos.metodo === 'cripto'
      ? `${datos.red} ${datos.direccion}`
      : `${datos.cbuAlias}${datos.banco ? ` (${datos.banco})` : ''}`;
  const aviso = {
    titulo: 'Pedido de retiro de un productor',
    detalle: 'Un productor pidió retirar plata que cobró ENTRÁ por sus ventas. Transferile y marcalo como pagado en entratickets.com/dashboard, pestaña Mi plata (abajo, Retiros pedidos).',
    datos: {
      Productor: u.email,
      Monto: `$${pedidoMonto.toLocaleString('es-AR')}`,
      Cobra_en: datos.metodo === 'ars' ? 'pesos' : datos.metodo === 'usd' ? 'dólares' : 'cripto',
      Titular: `${datos.titular} · ${datos.cuit}`,
      Destino: destino,
      Pedido: nuevoId,
    },
    clave: `retiro:${nuevoId}`,
    plata: true,
  };
  // Mismo criterio que el aviso de evento nuevo (api/organizador.ts): si el canal
  // de alertas está apagado, sale un mail común a la casilla publicada. Un pedido
  // de plata que nadie ve deja al productor esperando para siempre.
  const salio = await alerta(aviso);
  if (!salio) {
    const filas = Object.entries(aviso.datos)
      .map(([k, v]) => `<tr><td style="padding:4px 10px 4px 0;color:#71717A;font-size:13px;">${k.replace(/_/g, ' ')}</td><td style="padding:4px 0;font-size:13px;"><b>${txt(v, 200)}</b></td></tr>`)
      .join('');
    await deliver({
      to: CASILLA_RESPALDO,
      subject: aviso.titulo,
      html: `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#18181B;"><p style="font-size:15px;">${aviso.detalle}</p><table cellpadding="0" cellspacing="0">${filas}</table></div>`,
      attachments: [],
    }).catch(() => {});
  }

  return { status: 200, body: { ok: true, id: nuevoId, amount: pedidoMonto } };
}

// ─── admin ─────────────────────────────────────────────────────────────────

/** Todos los retiros, para el panel de admin (con los datos completos para transferir). */
export async function listarRetiros(u: UsuarioPanel): Promise<Resp> {
  if (!esAdmin(u)) return { status: 403, body: { error: 'Solo admin.' } };
  const snap = await getAdminDb().collection('payout_requests').orderBy('createdAt', 'desc').limit(200).get();
  return {
    status: 200,
    body: {
      retiros: snap.docs.map((d) => {
        const r = d.data() as any;
        return {
          id: d.id,
          organizerEmail: r.organizerEmail,
          amount: r.amount,
          status: r.status,
          datos: r.datos,
          createdAt: aMs(r.createdAt),
          resueltoAt: aMs(r.resueltoAt),
          nota: r.nota || '',
        };
      }),
    },
  };
}

/** Un admin marca un retiro como pagado (ya transfirió) o rechazado. */
export async function marcarRetiro(u: UsuarioPanel, body: any): Promise<Resp> {
  if (!esAdmin(u)) return { status: 403, body: { error: 'Solo admin.' } };
  const id = txt(body?.id, 60);
  const estado = txt(body?.estado, 20);
  if (!id || !['pagado', 'rechazado'].includes(estado)) return { status: 400, body: { error: 'Pedido inválido.' } };

  const ref = getAdminDb().collection('payout_requests').doc(id);
  try {
    await getAdminDb().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new Error('no_existe');
      // Solo se resuelve un pedido abierto: marcar dos veces "pagado" no puede
      // pisar quién y cuándo lo pagó.
      if ((snap.data() as any).status !== 'pedido') throw new Error('ya_resuelto');
      tx.update(ref, {
        status: estado,
        nota: txt(body?.nota, 300),
        resueltoAt: Timestamp.now(),
        resueltoPor: u.email,
      });
    });
  } catch (e: any) {
    if (e?.message === 'no_existe') return { status: 404, body: { error: 'Ese retiro no existe.' } };
    if (e?.message === 'ya_resuelto') return { status: 409, body: { error: 'Ese retiro ya estaba resuelto.' } };
    throw e;
  }
  return { status: 200, body: { ok: true } };
}
