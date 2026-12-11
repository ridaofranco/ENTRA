// La corrida completa del aviso de carrito contra una base EN MEMORIA y un envío
// falso. No toca Firestore ni manda mails. Correr:
//   npx tsx --test scripts/carrito-corrida.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { correrAvisoCarrito } from '../api/_cron-carrito.ts';
import { claveBaja } from '../api/_carrito.ts';

const H = 60 * 60 * 1000;
const AHORA = Date.UTC(2026, 11, 11, 15, 0, 0);
const fecha = (ms: number) => ({ toDate: () => new Date(ms), toMillis: () => ms });

// Firestore de juguete: lo justo que usa la tarea.
function baseFalsa(datos: Record<string, Record<string, any>>) {
  const lecturas = { n: 0 };
  const col = (nombre: string) => {
    const docs = (datos[nombre] ||= {});
    const consulta = (filtros: Array<[string, any]>, tope = Infinity) => ({
      where: (campo: string, _op: string, valor: any) => consulta([...filtros, [campo, valor]], tope),
      limit: (n: number) => consulta(filtros, n),
      get: async () => {
        const res = Object.entries(docs)
          .filter(([, d]) => filtros.every(([c, v]) => d[c] === v))
          .slice(0, tope)
          .map(([id, d]) => ({ id, data: () => d }));
        lecturas.n += res.length || 1;
        return { docs: res };
      },
    });
    return {
      ...consulta([]),
      doc: (id: string) => ({
        get: async () => { lecturas.n++; return { exists: id in docs, data: () => docs[id] }; },
        update: async (cambios: any) => { Object.assign(docs[id], cambios); },
      }),
    };
  };
  return { db: { collection: col }, lecturas, datos };
}

function escenario() {
  return baseFalsa({
    orders: {
      // Ana: abandonó hace 5 horas, dos intentos. Tiene que recibir UN aviso.
      a1: { status: 'pending', paymentMethod: 'mercadopago', total: 1, buyerEmail: 'ana@ejemplo.com', buyerName: 'Ana', eventId: 'ev1', createdAt: fecha(AHORA - 5 * H) },
      a2: { status: 'pending', paymentMethod: 'mercadopago', total: 1, buyerEmail: 'ana@ejemplo.com', buyerName: 'Ana', eventId: 'ev1', createdAt: fecha(AHORA - 4 * H) },
      // Beto: abandonó y después compró. Nada.
      b1: { status: 'pending', paymentMethod: 'mercadopago', total: 1, buyerEmail: 'beto@ejemplo.com', eventId: 'ev1', createdAt: fecha(AHORA - 6 * H) },
      b2: { status: 'confirmed', paymentMethod: 'mercadopago', total: 1, buyerEmail: 'beto@ejemplo.com', eventId: 'ev1', createdAt: fecha(AHORA - 5 * H) },
      // Caro: se dio de baja. Nada.
      c1: { status: 'pending', paymentMethod: 'mercadopago', total: 1, buyerEmail: 'caro@ejemplo.com', eventId: 'ev1', createdAt: fecha(AHORA - 5 * H) },
      // Dani: la tarjeta rebotó (ya recibió el mail de pago rechazado). Nada.
      d1: { status: 'pending', paymentMethod: 'mercadopago', total: 1, buyerEmail: 'dani@ejemplo.com', eventId: 'ev1', createdAt: fecha(AHORA - 5 * H), paymentStatus: 'rejected' },
      // Eze: evento agotado. Nada.
      e1: { status: 'pending', paymentMethod: 'mercadopago', total: 1, buyerEmail: 'eze@ejemplo.com', eventId: 'ev2', createdAt: fecha(AHORA - 5 * H) },
    },
    events: {
      ev1: { status: 'active', title: 'Fiesta Uno', date: fecha(AHORA + 72 * H), tickets: [{ type: 'General', available: 6 }] },
      ev2: { status: 'active', title: 'Fiesta Dos', date: fecha(AHORA + 72 * H), tickets: [{ type: 'General', available: 0 }] },
    },
    avisos_baja: { [claveBaja('caro@ejemplo.com')]: { tipo: 'carrito' } },
  });
}

const enviadorFalso = () => {
  const mails: any[] = [];
  const enviar = async (m: any) => { mails.push(m); return { ok: true as const }; };
  return { mails, enviar };
};

test('apagado: no lee ni una orden ni manda nada', async () => {
  const b = escenario();
  const { mails, enviar } = enviadorFalso();
  const r = await correrAvisoCarrito({ db: b.db, enviar, env: {}, ahora: AHORA });
  assert.equal(r.modo, 'off');
  assert.equal(b.lecturas.n, 0);
  assert.equal(mails.length, 0);
});

test('prueba: todo va a la casilla de prueba y ningún comprador queda marcado como avisado', async () => {
  const b = escenario();
  const { mails, enviar } = enviadorFalso();
  const env = { AVISO_CARRITO: 'prueba', AVISO_CARRITO_PRUEBA_A: 'prueba@entratickets.com', INTERNAL_API_SECRET: 's' };
  const r: any = await correrAvisoCarrito({ db: b.db, enviar, env, ahora: AHORA, base: 'https://www.entratickets.com' });
  assert.equal(r.enviados, 1);
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, 'prueba@entratickets.com');
  assert.match(mails[0].subject, /^\[PRUEBA para ana@ejemplo\.com\] Tu compra para Fiesta Uno/);
  assert.match(mails[0].html, /Quedan 6 entradas a la venta/);
  assert.match(mails[0].headers['List-Unsubscribe'], /baja-avisos/);
  assert.equal(b.datos.orders.a1.carritoAvisoAt, undefined);
  assert.ok(b.datos.orders.a1.carritoPruebaAt);
  // Segunda corrida: la casilla de prueba no recibe lo mismo otra vez.
  const r2: any = await correrAvisoCarrito({ db: b.db, enviar, env, ahora: AHORA });
  assert.equal(r2.enviados, 0);
  assert.equal(mails.length, 1);
});

test('on: un aviso a Ana, nadie más, y no se repite', async () => {
  const b = escenario();
  const { mails, enviar } = enviadorFalso();
  const env = { AVISO_CARRITO: 'on', INTERNAL_API_SECRET: 's' };
  const r: any = await correrAvisoCarrito({ db: b.db, enviar, env, ahora: AHORA });
  assert.equal(r.enviados, 1);
  assert.deepEqual(mails.map((m) => m.to), ['ana@ejemplo.com']);
  assert.equal(b.datos.orders.a1.carritoAvisoEstado, 'enviado');
  assert.equal(b.datos.orders.a2.carritoAvisoEstado, 'enviado');
  assert.equal(r.salteados['ya compró'], 1);
  assert.equal(r.salteados['se dio de baja'], 1);
  assert.equal(r.salteados['sin entradas a la venta'], 1);
  const r2: any = await correrAvisoCarrito({ db: b.db, enviar, env, ahora: AHORA + H });
  assert.equal(r2.enviados, 0);
  assert.equal(mails.length, 1);
});

test('si el envío falla, la orden queda marcada como fallida y no se reintenta sola', async () => {
  const b = escenario();
  const env = { AVISO_CARRITO: 'on', INTERNAL_API_SECRET: 's' };
  const r: any = await correrAvisoCarrito({ db: b.db, enviar: async () => ({ ok: false, error: 'x' }), env, ahora: AHORA });
  assert.equal(r.fallidos, 1);
  assert.equal(b.datos.orders.a1.carritoAvisoEstado, 'fallido');
});
