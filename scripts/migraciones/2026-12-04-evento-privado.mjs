// MIGRACIÓN DEL 4/12/2026 · lo que no es público de un evento pasa a `event_private`
//
// Qué hace: por cada documento de `events` crea (o completa) `event_private/{id}`
// con organizerId, organizerEmail, ticketsSold y totalRevenue, y con `limpiar`
// saca esos tres últimos campos del documento público. No borra ningún documento.
// Ya se corrió en producción el 4/12/2026; queda acá como registro y por si hay
// que repetirla (se puede correr más de una vez sin romper nada).
//
// Uso (la cuenta de servicio va en la variable de entorno, nunca en el repo):
//   FIREBASE_SERVICE_ACCOUNT="$(cat cuenta.json)" node scripts/migraciones/2026-12-04-evento-privado.mjs respaldo ./respaldos
//   FIREBASE_SERVICE_ACCOUNT=... node scripts/migraciones/2026-12-04-evento-privado.mjs copiar
//   FIREBASE_SERVICE_ACCOUNT=... node scripts/migraciones/2026-12-04-evento-privado.mjs limpiar
// Orden: respaldo → copiar → publicar el código que lee `event_private` → limpiar.

import { cert, initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import fs from 'node:fs';

const cuenta = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}');
if (!cuenta.project_id) { console.error('Falta FIREBASE_SERVICE_ACCOUNT.'); process.exit(2); }
const baseId = process.env.FIREBASE_DATABASE_ID || 'ai-studio-1f48d1a4-8f81-4978-8af2-62a9d8c7f9ea';
const db = getFirestore(initializeApp({ credential: cert(cuenta) }), baseId);

const [paso, carpeta = '.'] = process.argv.slice(2);
const eventos = await db.collection('events').get();

if (paso === 'respaldo') {
  const sello = new Date().toISOString().replace(/[:.]/g, '-');
  const privados = await db.collection('event_private').get();
  const volcar = (nombre, snap) =>
    fs.writeFileSync(`${carpeta}/${nombre}-${sello}.json`, JSON.stringify(snap.docs.map((d) => ({ id: d.id, data: d.data() })), null, 1), { mode: 0o600 });
  volcar('events', eventos);
  volcar('event_private', privados);
  console.log(`respaldo en ${carpeta}: ${eventos.size} eventos, ${privados.size} privados`);
} else if (paso === 'copiar' || paso === 'limpiar') {
  for (const d of eventos.docs) {
    await db.runTransaction(async (tx) => {
      const ev = (await tx.get(d.ref)).data();
      const ref = db.collection('event_private').doc(d.id);
      const snap = await tx.get(ref);
      const priv = snap.exists ? snap.data() : {};
      tx.set(ref, {
        organizerId: String(ev.organizerId ?? priv.organizerId ?? ''),
        organizerEmail: String(priv.organizerEmail || ev.organizerEmail || ''),
        // El mayor de los dos: si una venta entró por el código viejo entre un paso y otro, no se pierde.
        ticketsSold: Math.max(Number(priv.ticketsSold) || 0, Number(ev.ticketsSold) || 0),
        totalRevenue: Math.max(Number(priv.totalRevenue) || 0, Number(ev.totalRevenue) || 0),
        updatedAt: Timestamp.now(),
        ...(snap.exists ? {} : { createdAt: Timestamp.now() }),
      }, { merge: true });
      if (paso === 'limpiar') {
        tx.update(d.ref, { organizerEmail: FieldValue.delete(), ticketsSold: FieldValue.delete(), totalRevenue: FieldValue.delete() });
      }
    });
    console.log(paso, d.id);
  }
} else {
  console.error('Uso: respaldo <carpeta> | copiar | limpiar');
  process.exit(2);
}
process.exit(0);
