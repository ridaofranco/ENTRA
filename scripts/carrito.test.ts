// Pruebas del aviso de carrito y del «quedan pocas», con datos simulados.
// No toca Firestore ni manda mails. Correr: npx tsx --test scripts/carrito.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  leerConfig, agrupar, motivoParaNoAvisar, motivoEventoNoSirve, quedanParaMail,
  verificarBaja, linkBaja, claveBaja, linkCompra, DEMORA_MS, type Orden,
} from '../api/_carrito.ts';
import { buildCarritoHTML, asuntoCarrito } from '../api/_event-mails.ts';
import { quedanPocas, quedanPocasEvento, tandaALaVenta } from '../src/lib/stock.ts';

const H = 60 * 60 * 1000;
const AHORA = Date.UTC(2026, 11, 11, 15, 0, 0);
const hace = (ms: number) => new Date(AHORA - ms);

const orden = (id: string, extra: any = {}): Orden => ({
  id,
  data: {
    status: 'pending', paymentMethod: 'mercadopago', total: 15000,
    buyerEmail: 'ana@ejemplo.com', buyerName: 'Ana Gómez', eventId: 'ev1',
    createdAt: hace(5 * H), ...extra,
  },
});

const evento = (extra: any = {}) => ({
  status: 'active', title: 'Fiesta de prueba', date: new Date(AHORA + 3 * 24 * H),
  tickets: [{ type: 'General', available: 120 }], ...extra,
});

// ── Configuración: apagado por defecto ────────────────────────────────────────
test('sin variables queda apagado', () => {
  assert.equal(leerConfig({}).modo, 'off');
  assert.equal(leerConfig({ AVISO_CARRITO: 'off', INTERNAL_API_SECRET: 'x' }).modo, 'off');
  assert.equal(leerConfig({ AVISO_CARRITO: 'si', INTERNAL_API_SECRET: 'x' }).modo, 'off');
});
test('on sin secreto queda apagado', () => {
  assert.equal(leerConfig({ AVISO_CARRITO: 'on' }).modo, 'off');
});
test('prueba exige una dirección de prueba válida', () => {
  assert.equal(leerConfig({ AVISO_CARRITO: 'prueba', INTERNAL_API_SECRET: 'x' }).modo, 'off');
  assert.equal(leerConfig({ AVISO_CARRITO: 'prueba', INTERNAL_API_SECRET: 'x', AVISO_CARRITO_PRUEBA_A: 'sinarroba' }).modo, 'off');
  const c = leerConfig({ AVISO_CARRITO: 'prueba', INTERNAL_API_SECRET: 'x', AVISO_CARRITO_PRUEBA_A: 'Prueba@Ejemplo.com' });
  assert.equal(c.modo, 'prueba');
  assert.equal(c.pruebaA, 'prueba@ejemplo.com');
});

// ── Qué órdenes cuentan ───────────────────────────────────────────────────────
test('solo entre 3 y 24 horas', () => {
  assert.equal(agrupar([orden('a', { createdAt: hace(1 * H) })], AHORA).length, 0);
  assert.equal(agrupar([orden('b', { createdAt: hace(30 * H) })], AHORA).length, 0);
  assert.equal(agrupar([orden('c')], AHORA).length, 1);
});
test('si MercadoPago informó algo, no se avisa', () => {
  for (const extra of [{ paymentStatus: 'rejected' }, { paymentStatus: 'pending' }, { mpPaymentId: '1' }, { paymentFailedEmailAt: 'x' }]) {
    assert.equal(agrupar([orden('a', extra)], AHORA).length, 0, JSON.stringify(extra));
  }
});
test('gratis, confirmadas y ya avisadas quedan afuera', () => {
  assert.equal(agrupar([orden('a', { total: 0 })], AHORA).length, 0);
  assert.equal(agrupar([orden('b', { status: 'confirmed' })], AHORA).length, 0);
  assert.equal(agrupar([orden('c', { carritoAvisoAt: new Date() })], AHORA).length, 0);
  assert.equal(agrupar([orden('d', { buyerEmail: 'roto.com' })], AHORA).length, 0);
});
test('dos intentos de la misma persona y evento son un solo aviso', () => {
  const g = agrupar([orden('a'), orden('b', { buyerEmail: 'ANA@ejemplo.com ', createdAt: hace(4 * H) }), orden('c', { eventId: 'ev2' })], AHORA);
  assert.equal(g.length, 2);
  assert.deepEqual(g.find((x) => x.eventId === 'ev1')?.orderIds, ['a', 'b']);
});
test('si ya compró ese evento, o empezó otra compra hace poco, no', () => {
  const [g] = agrupar([orden('a')], AHORA);
  assert.equal(motivoParaNoAvisar(g, [orden('a')], AHORA), null);
  assert.equal(motivoParaNoAvisar(g, [orden('a'), orden('z', { status: 'confirmed' })], AHORA), 'ya compró');
  assert.equal(motivoParaNoAvisar(g, [orden('a'), orden('z', { createdAt: hace(DEMORA_MS - 60_000) })], AHORA), 'empezó otra compra hace poco');
  // Una compra confirmada de OTRO evento no frena el aviso.
  assert.equal(motivoParaNoAvisar(g, [orden('a'), orden('z', { status: 'confirmed', eventId: 'otro' })], AHORA), null);
});

// ── El evento ─────────────────────────────────────────────────────────────────
test('evento pasado, pausado o agotado no se avisa', () => {
  assert.equal(motivoEventoNoSirve(evento(), AHORA), null);
  assert.equal(motivoEventoNoSirve(evento({ date: hace(2 * H) }), AHORA), 'el evento ya pasó');
  assert.equal(motivoEventoNoSirve(evento({ status: 'paused' }), AHORA), 'el evento no está a la venta');
  assert.equal(motivoEventoNoSirve(evento({ tickets: [{ type: 'General', available: 0 }] }), AHORA), 'sin entradas a la venta');
  assert.equal(motivoEventoNoSirve(null, AHORA), 'el evento no existe');
});
test('evento de varios días que ya arrancó pero sigue: se avisa', () => {
  const ev = evento({ date: hace(24 * H), days: [{ date: hace(24 * H) }, { date: new Date(AHORA + 24 * H) }] });
  assert.equal(motivoEventoNoSirve(ev, AHORA), null);
});
test('la preventa cerrada no cuenta como entradas a la venta', () => {
  const ev = evento({ officialSaleLaunched: true, tickets: [{ type: 'Preventa', available: 50 }, { type: 'General', available: 0 }] });
  assert.equal(motivoEventoNoSirve(ev, AHORA), 'sin entradas a la venta');
});
test('quedan N en el mail solo con número real y chico', () => {
  assert.equal(quedanParaMail(evento()), null);
  assert.equal(quedanParaMail(evento({ tickets: [{ type: 'General', available: 7 }] })), 7);
});

// ── Baja ──────────────────────────────────────────────────────────────────────
test('el link de baja es auténtico y no se puede armar a mano', () => {
  const link = new URL(linkBaja('https://www.entratickets.com', 'Ana@Ejemplo.com', 'secreto'));
  assert.equal(link.pathname, '/baja-avisos');
  const e = link.searchParams.get('e');
  const t = link.searchParams.get('t');
  assert.equal(verificarBaja(e, t, 'secreto'), 'ana@ejemplo.com');
  assert.equal(verificarBaja(e, t, 'otro-secreto'), null);
  assert.equal(verificarBaja(Buffer.from('otra@ejemplo.com').toString('base64url'), t, 'secreto'), null);
  assert.equal(verificarBaja(e, 'x', 'secreto'), null);
  assert.equal(claveBaja('ANA@ejemplo.com'), claveBaja(' ana@ejemplo.com'));
});

// ── El mail ───────────────────────────────────────────────────────────────────
test('el mail no muestra precios, trae los dos links y escapa el título', () => {
  const html = buildCarritoHTML({
    buyerName: 'Ana Gómez', eventTitle: 'Fiesta <b>X</b>', eventDate: 'sáb 19 dic',
    linkCompra: linkCompra('https://www.entratickets.com', 'ev1'),
    linkBaja: 'https://www.entratickets.com/baja-avisos?e=a&t=b', quedan: 4,
  });
  assert.ok(!/\$\s?\d/.test(html), 'no tiene que haber precios');
  assert.ok(html.includes('utm_campaign=carrito'));
  assert.ok(html.includes('/baja-avisos?e=a&amp;t=b'));
  assert.ok(html.includes('Quedan 4 entradas a la venta'));
  assert.ok(!html.includes('<b>X</b>'));
  assert.equal(asuntoCarrito({ eventTitle: 'Fiesta' }), 'Tu compra para Fiesta quedó sin terminar');
  const sinStock = buildCarritoHTML({ eventTitle: 'F', linkCompra: 'x', linkBaja: 'y', quedan: null });
  assert.ok(!sinStock.includes('Quedan'));
});

// ── «Quedan pocas» en la web ──────────────────────────────────────────────────
test('quedan pocas por tanda', () => {
  assert.equal(quedanPocas({ type: 'VIP', available: 3 }), 3);
  assert.equal(quedanPocas({ type: 'VIP', available: 11 }), null);
  assert.equal(quedanPocas({ type: 'VIP', available: 0 }), null);
  assert.equal(quedanPocas({ type: 'VIP' }), null);
});
test('en la cartelera cuenta solo lo que está a la venta', () => {
  // Antes: 4 de preventa cerrada + 0 de general = «últimas» por algo que no se vende.
  const ev = { officialSaleLaunched: true, tickets: [{ type: 'Preventa', available: 4 }, { type: 'General', available: 0 }] };
  assert.equal(quedanPocasEvento(ev), null);
  assert.equal(tandaALaVenta(ev, ev.tickets[0]), false);
  // General con 6 y VIP con 2: quedan 8 en total.
  assert.equal(quedanPocasEvento({ tickets: [{ type: 'General', available: 6 }, { type: 'VIP', available: 2 }] }), 8);
  // Una tanda con 3 y otra con 200: no se avisa, hay entrada igual.
  assert.equal(quedanPocasEvento({ tickets: [{ type: 'VIP', available: 3 }, { type: 'General', available: 200 }] }), null);
  // Antes de la venta general solo cuenta la preventa.
  assert.equal(quedanPocasEvento({ tickets: [{ type: 'Preventa', available: 5 }, { type: 'General', available: 300 }] }), 5);
});
