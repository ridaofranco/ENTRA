// LO QUE NO ES PÚBLICO DE UN EVENTO (4/12/2026)
// El documento de `events` es la cartelera: lo lee cualquiera, sin sesión, y
// Firestore no deja ocultar campos de un documento legible. Hasta hoy ahí iban
// también el mail del productor y lo vendido y facturado. Ahora viven en
// `event_private/{eventId}`, que solo leen el productor dueño y un administrador
// (ver firestore.rules).
//
// Mientras un evento viejo no tenga su documento privado, los contadores se
// toman de los campos que todavía estén en el evento: así ninguna venta se
// pierde en el medio de la migración.

import { Timestamp, type DocumentSnapshot, type Firestore } from 'firebase-admin/firestore';

export const COLECCION_PRIVADA = 'event_private';

export function refPrivado(db: Firestore, eventId: string) {
  return db.collection(COLECCION_PRIVADA).doc(eventId);
}

/** Los contadores vigentes: el documento privado si existe; si no, lo que quedó en el evento. */
export function contadores(privSnap: DocumentSnapshot | null, event: any): { ticketsSold: number; totalRevenue: number } {
  const priv: any = privSnap && privSnap.exists ? privSnap.data() : null;
  return {
    ticketsSold: Number(priv?.ticketsSold ?? event?.ticketsSold) || 0,
    totalRevenue: Number(priv?.totalRevenue ?? event?.totalRevenue) || 0,
  };
}

/** Lo que se guarda en el documento privado después de una venta o una reserva. */
export function privadoActualizado(
  privSnap: DocumentSnapshot | null,
  event: any,
  suma: { entradas: number; facturado: number },
) {
  const priv: any = privSnap && privSnap.exists ? privSnap.data() : null;
  const base = contadores(privSnap, event);
  return {
    organizerId: String(priv?.organizerId ?? event?.organizerId ?? ''),
    organizerEmail: String(priv?.organizerEmail ?? event?.organizerEmail ?? ''),
    ticketsSold: base.ticketsSold + suma.entradas,
    totalRevenue: base.totalRevenue + suma.facturado,
    updatedAt: Timestamp.now(),
  };
}
