// Pruebas de los links de RRPP, sin Firestore ni red: node --test scripts/pruebas/rrpp.test.mjs
// (Node 24 corre los .ts directo.) Cubre el código, la captura del link en el
// navegador, la búsqueda del servidor con una base simulada y el resumen del panel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizarCodigo, sugerirCodigo, linkRrpp, eventoDelPath,
  capturarRrpp, leerRrpp, resumenRrpp,
} from '../../src/lib/rrpp.ts';
import { buscarRrpp, saneaCodigoRrpp } from '../../api/_rrpp.ts';

test('normaliza códigos', () => {
  assert.equal(normalizarCodigo('juli pérez'), 'JULIPEREZ');
  assert.equal(normalizarCodigo('  -ab- '), 'AB');
  assert.equal(normalizarCodigo('a'), '');
  assert.equal(normalizarCodigo('<script>'), 'SCRIPT');
  assert.equal(normalizarCodigo('x'.repeat(40)).length, 20);
  assert.equal(saneaCodigoRrpp('ju<li>'), 'JULI');
});

test('sugiere un código libre', () => {
  assert.equal(sugerirCodigo('Juli Pérez'), 'JULIPEREZ');
  assert.equal(sugerirCodigo('Juli Pérez', ['JULIPEREZ']), 'JULIPEREZ2');
  assert.equal(sugerirCodigo(''), 'RRPP');
});

test('arma el link y lee el evento del path', () => {
  assert.equal(linkRrpp('https://www.entratickets.com/', '/evento/fiesta-abc123', 'JULI'),
    'https://www.entratickets.com/evento/fiesta-abc123?rp=JULI');
  assert.equal(eventoDelPath('/evento/fiesta-de-fin-de-ano-abc123'), 'abc123');
  assert.equal(eventoDelPath('/eventos'), '');
});

function navegador(url) {
  const u = new URL(url);
  const store = new Map();
  globalThis.window = { location: { search: u.search, pathname: u.pathname } };
  globalThis.sessionStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };
  return (nuevaUrl) => {
    const n = new URL(nuevaUrl);
    globalThis.window.location = { search: n.search, pathname: n.pathname };
  };
}

test('captura el código para ese evento y no para otro', () => {
  const ir = navegador('https://www.entratickets.com/evento/fiesta-abc123?rp=juli');
  capturarRrpp();
  assert.equal(leerRrpp('abc123'), 'JULI');
  assert.equal(leerRrpp('otro999'), null);
  // navegar sin ?rp= no lo borra
  ir('https://www.entratickets.com/checkout');
  capturarRrpp();
  assert.equal(leerRrpp('abc123'), 'JULI');
  // otro link del mismo evento: gana el último
  ir('https://www.entratickets.com/evento/fiesta-abc123?rp=MATI');
  capturarRrpp();
  assert.equal(leerRrpp('abc123'), 'MATI');
});

test('sin sessionStorage no rompe nada', () => {
  globalThis.window = { location: { search: '?rp=JULI', pathname: '/evento/x-abc' } };
  globalThis.sessionStorage = { getItem() { throw new Error('bloqueado'); }, setItem() { throw new Error('bloqueado'); } };
  assert.doesNotThrow(() => capturarRrpp());
  assert.equal(leerRrpp('abc'), null);
});

function baseSimulada(docs, { falla = false } = {}) {
  return {
    collection(nombre) {
      assert.equal(nombre, 'rrpp_links');
      const filtros = [];
      const q = {
        where(campo, op, valor) { filtros.push([campo, valor]); return q; },
        limit() { return q; },
        async get() {
          if (falla) throw new Error('RESOURCE_EXHAUSTED');
          const hits = docs.filter((d) => filtros.every(([c, v]) => d.data[c] === v));
          return { empty: hits.length === 0, docs: hits.map((d) => ({ id: d.id, data: () => d.data })) };
        },
      };
      return q;
    },
  };
}

test('el servidor solo acepta códigos activos del mismo evento', async () => {
  const db = baseSimulada([
    { id: 'l1', data: { eventId: 'ev1', code: 'JULI', name: 'Juli <b>Pérez</b>', active: true } },
    { id: 'l2', data: { eventId: 'ev1', code: 'MATI', name: 'Mati', active: false } },
    { id: 'l3', data: { eventId: 'ev2', code: 'SOFI', name: 'Sofi', active: true } },
  ]);
  assert.deepEqual(await buscarRrpp(db, 'ev1', 'juli'), { id: 'l1', code: 'JULI', name: 'Juli bPérez/b' });
  assert.equal(await buscarRrpp(db, 'ev1', 'MATI'), null, 'pausado');
  assert.equal(await buscarRrpp(db, 'ev1', 'SOFI'), null, 'otro evento');
  assert.equal(await buscarRrpp(db, 'ev1', 'NADIE'), null, 'no existe');
  assert.equal(await buscarRrpp(db, 'ev1', null), null, 'sin código');
});

test('si Firestore falla, la compra sigue sin código', async () => {
  const errOrig = console.error; console.error = () => {};
  try {
    assert.equal(await buscarRrpp(baseSimulada([], { falla: true }), 'ev1', 'JULI'), null);
  } finally { console.error = errOrig; }
});

test('el panel suma por persona sin cortesías ni devueltas', () => {
  const links = [
    { id: 'l1', eventId: 'ev1', name: 'Juli', code: 'JULI', active: true },
    { id: 'l2', eventId: 'ev1', name: 'Mati', code: 'MATI', active: false },
    { id: 'l3', eventId: 'ev1', name: 'Sofi', code: 'SOFI' },
  ];
  const orders = [
    { id: 'o1', rrpp: { code: 'JULI' } },
    { id: 'o2', rrpp: { code: 'MATI' } },
    { id: 'o3', rrpp: null },
    { id: 'o4', rrpp: { code: 'BORRADO' } },
  ];
  const tickets = [
    { orderId: 'o1', rrppCode: 'JULI', status: 'valid', price: 10000 },
    { orderId: 'o1', rrppCode: 'JULI', status: 'used', price: 10000 },
    { orderId: 'o1', status: 'valid', price: 10000 },               // sin campo: lo toma de la orden
    { orderId: 'o2', rrppCode: 'MATI', status: 'refunded', price: 8000 },
    { orderId: 'o2', rrppCode: 'MATI', status: 'valid', price: 8000 },
    { orderId: 'o3', status: 'valid', price: 5000 },
    { orderId: 'o4', rrppCode: 'BORRADO', status: 'valid', price: 7000 },
    { status: 'valid', isCourtesy: true, price: 0 },
  ];
  const { filas, sinLink } = resumenRrpp(links, tickets, orders);
  assert.deepEqual(filas.map((f) => [f.code, f.entradas, f.ordenes, f.recaudado, f.active]), [
    ['JULI', 3, 1, 30000, true],
    ['MATI', 1, 1, 8000, false],
    ['SOFI', 0, 0, 0, true],
  ]);
  assert.deepEqual(sinLink, { entradas: 2, recaudado: 12000 });
});
