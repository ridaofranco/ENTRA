// LO QUE NO ES PÚBLICO DE UN EVENTO (4/12/2026)
// El documento de `events` es la cartelera y lo lee cualquiera. El mail del
// productor y lo vendido y facturado viven en `event_private/{eventId}`, que
// solo leen el productor dueño y un administrador (ver firestore.rules). Acá
// está lo que usan el panel y el control de acceso para leerlo y sumárselo al
// evento que ya tienen en pantalla.

import { collection, onSnapshot, query, where, doc } from 'firebase/firestore';
import { db } from './firebase';

export const COLECCION_PRIVADA = 'event_private';

export type EventoPrivado = {
  organizerId?: string;
  organizerEmail?: string;
  ticketsSold?: number;
  totalRevenue?: number;
};

/** El evento con sus datos privados encima. Si todavía no hay documento privado, queda como vino. */
export function conPrivado<T extends { id: string }>(evento: T, privado?: EventoPrivado | null): T {
  const e: any = evento;
  return {
    ...evento,
    organizerEmail: privado?.organizerEmail ?? e.organizerEmail ?? '',
    ticketsSold: Number(privado?.ticketsSold ?? e.ticketsSold) || 0,
    totalRevenue: Number(privado?.totalRevenue ?? e.totalRevenue) || 0,
  };
}

/**
 * Escucha los documentos privados que esta sesión puede leer: todos si es
 * administrador, los propios si es productor. Devuelve cómo cortar la escucha.
 */
export function escucharPrivados(
  quien: { uid: string; esAdmin: boolean },
  alCambiar: (porId: Record<string, EventoPrivado>) => void,
): () => void {
  const q = quien.esAdmin
    ? query(collection(db, COLECCION_PRIVADA))
    : query(collection(db, COLECCION_PRIVADA), where('organizerId', '==', quien.uid));
  return onSnapshot(
    q,
    (snap) => {
      const porId: Record<string, EventoPrivado> = {};
      snap.docs.forEach((d) => { porId[d.id] = d.data() as EventoPrivado; });
      alCambiar(porId);
    },
    // Sin permiso o sin red: el panel sigue andando con lo que tenga el evento.
    () => alCambiar({}),
  );
}

/** Escucha el documento privado de un evento puntual. */
export function escucharPrivado(eventId: string, alCambiar: (privado: EventoPrivado | null) => void): () => void {
  return onSnapshot(
    doc(db, COLECCION_PRIVADA, eventId),
    (snap) => alCambiar(snap.exists() ? (snap.data() as EventoPrivado) : null),
    () => alCambiar(null),
  );
}
