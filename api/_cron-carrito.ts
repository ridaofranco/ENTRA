// ============================================================================
// TAREA: AVISO DE COMPRA SIN TERMINAR (carrito abandonado)
// ============================================================================
// Se dispara por /api/cron/aviso-carrito (la puerta única de los crons, con la
// misma autenticación que las demás). Las reglas de a quién se le escribe están
// en api/_carrito.ts y se prueban con datos simulados en scripts/carrito.test.ts.
//
// ⚠️ APAGADO POR DEFECTO. Sin AVISO_CARRITO=on o =prueba en Vercel, esta tarea
// devuelve «apagado» sin leer ni una orden de Firestore (no gasta cupo de
// lecturas). En «prueba» le manda a AVISO_CARRITO_PRUEBA_A los mails que le
// habría mandado a cada comprador, sin marcar nada en las órdenes. Pasar a «on»
// lo decide Franco (ver el informe nd-entra-avisos).
//
// Candado ANTES de mandar, igual que el recordatorio: la orden queda con
// carritoAvisoAt antes del envío. Peor perder un aviso que mandarlo dos veces.

import { Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from './_lib/firebaseAdmin.js';
import { deliver } from './_mailer.js';
import { asuntoCarrito, buildCarritoHTML } from './_event-mails.js';
import {
  leerConfig, agrupar, motivoParaNoAvisar, motivoEventoNoSirve, quedanParaMail,
  claveBaja, linkBaja, linkCompra, MAX_MAILS_POR_CORRIDA, type Orden,
} from './_carrito.js';

const PUBLIC_URL = process.env.PUBLIC_BASE_URL || 'https://www.entratickets.com';

function fechaTexto(ev: any): string {
  const f = ev?.date?.toDate ? ev.date.toDate() : null;
  if (!f || ev?.isDateTBD) return '';
  const dia = f.toLocaleDateString('es-AR', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Argentina/Buenos_Aires',
  });
  if (ev.isTimeTBD) return dia;
  const hora = f.toLocaleTimeString('es-AR', {
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires',
  });
  return `${dia} · ${hora} hs`;
}

// `deps` existe para las pruebas (scripts/carrito-corrida.test.ts): una base en
// memoria, un envío falso y un reloj fijo. En producción no se pasa nada.
export async function correrAvisoCarrito(deps: {
  db?: any;
  enviar?: typeof deliver;
  env?: Record<string, string | undefined>;
  ahora?: number;
  base?: string;
} = {}) {
  const cfg = leerConfig(deps.env || process.env);
  if (cfg.modo === 'off') {
    // Sin tocar Firestore: apagado de verdad.
    return { ok: true, modo: 'off', motivo: cfg.motivo };
  }

  const db = deps.db || getAdminDb();
  const enviar = deps.enviar || deliver;
  const ahora = deps.ahora ?? Date.now();
  const base = deps.base || PUBLIC_URL;

  // Mismo criterio que reconciliar: un solo filtro (sin índice compuesto) y la
  // ventana de tiempo se aplica en memoria.
  const snap = await db.collection('orders').where('status', '==', 'pending').limit(300).get();
  // En prueba, cada orden se prueba una sola vez (carritoPruebaAt), para que la
  // casilla de prueba no reciba el mismo mail en cada corrida. Esa marca no
  // frena el aviso real cuando se pase a «on».
  const ordenes: Orden[] = snap.docs
    .map((d) => ({ id: d.id, data: d.data() }))
    .filter((o) => cfg.modo !== 'prueba' || !o.data?.carritoPruebaAt);
  const grupos = agrupar(ordenes, ahora);

  const eventos = new Map<string, any>();
  let enviados = 0;
  let fallidos = 0;
  const salteados: Record<string, number> = {};
  const saltear = (m: string) => { salteados[m] = (salteados[m] || 0) + 1; };

  for (const g of grupos) {
    if (enviados + fallidos >= MAX_MAILS_POR_CORRIDA) { saltear('tope de la corrida'); continue; }

    // ¿Se dio de baja?
    const baja = await db.collection('avisos_baja').doc(claveBaja(g.email)).get();
    if (baja.exists) { saltear('se dio de baja'); continue; }

    // Todas las órdenes de ese mail (un filtro de un campo: no pide índice).
    const delMail = await db.collection('orders').where('buyerEmail', '==', g.email).limit(50).get();
    const motivo = motivoParaNoAvisar(g, delMail.docs.map((d) => ({ id: d.id, data: d.data() })), ahora);
    if (motivo) { saltear(motivo); continue; }

    if (!eventos.has(g.eventId)) {
      const evSnap = await db.collection('events').doc(g.eventId).get();
      eventos.set(g.eventId, evSnap.exists ? evSnap.data() : null);
    }
    const ev = eventos.get(g.eventId);
    const motivoEv = motivoEventoNoSirve(ev, ahora);
    if (motivoEv) { saltear(motivoEv); continue; }

    const destino = cfg.modo === 'prueba' ? (cfg.pruebaA as string) : g.email;

    // Candado antes de mandar. En «on» es el candado real; en prueba es solo la
    // marca de «ya probada» (el comprador no recibe nada).
    await Promise.all(g.orderIds.map((id) =>
      db.collection('orders').doc(id).update(
        cfg.modo === 'on'
          ? { carritoAvisoAt: Timestamp.now(), carritoAvisoEstado: 'enviando' }
          : { carritoPruebaAt: Timestamp.now() },
      ),
    ));

    const baja_ = linkBaja(base, g.email, cfg.secreto as string);
    const html = buildCarritoHTML({
      buyerName: g.nombre,
      eventTitle: ev.title || 'tu evento',
      eventDate: fechaTexto(ev),
      eventVenue: ev.isVenueTBD ? '' : [ev.venue, ev.location].filter(Boolean).join(', '),
      linkCompra: linkCompra(base, g.eventId),
      linkBaja: baja_,
      quedan: quedanParaMail(ev),
    });
    const asunto = asuntoCarrito({ eventTitle: ev.title || 'tu evento' });

    const r = await enviar({
      to: destino,
      subject: cfg.modo === 'prueba' ? `[PRUEBA para ${g.email}] ${asunto}` : asunto,
      html,
      attachments: [],
      headers: {
        'List-Unsubscribe': `<${baja_}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    }).catch((e) => ({ ok: false, error: e instanceof Error ? e.message : String(e) }));

    if (r.ok) enviados++;
    else { fallidos++; console.error(`[aviso-carrito] no salió (${g.orderIds.join(',')}):`, (r as any).error); }

    if (cfg.modo === 'on') {
      await Promise.all(g.orderIds.map((id) =>
        db.collection('orders').doc(id).update({ carritoAvisoEstado: r.ok ? 'enviado' : 'fallido' }).catch(() => {}),
      ));
    }
  }

  console.log(`[aviso-carrito] modo=${cfg.modo} pendientes=${ordenes.length} grupos=${grupos.length} enviados=${enviados} fallidos=${fallidos} salteados=${JSON.stringify(salteados)}`);
  return { ok: true, modo: cfg.modo, pendientes: ordenes.length, grupos: grupos.length, enviados, fallidos, salteados };
}
