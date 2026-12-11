// ============================================================================
// LINKS DE RRPP — cuánto vendió cada relacionista (11/12/2026)
// ============================================================================
// El productor arma en el panel del evento un link por cada relacionista
// (nombre y código corto). El link es la página del evento con `?rp=CODIGO`.
// Quien entra por ahí y compra queda asociado a ese código: se guarda en la
// orden y en cada entrada, y el panel suma por persona cuántas entradas vendió
// y cuánto se recaudó con ellas.
//
// Qué NO hace, a propósito: no cambia montos, no aplica descuento, no paga
// comisiones a nadie y no frena una compra si el código no existe. Es un
// conteo. Medir no puede costar una venta (mismo criterio que attribution.ts).
//
// Cómo viaja el código:
//   1) capturarRrpp() corre una vez al abrir la app (main.tsx), lee `?rp=` y lo
//      guarda en sessionStorage junto al evento de la URL.
//   2) el checkout lo manda a /api/create-payment con leerRrpp(eventId).
//   3) el servidor lo busca en `rrpp_links` de ESE evento. Si no existe o está
//      pausado, la compra sigue igual y sin código.
//
// Criterio: gana el último link de RRPP que la persona abrió para ese evento.
// Un link de RRPP de otro evento no cuenta para este.
// ============================================================================

export const PARAM_RRPP = 'rp';
const CLAVE = 'entra_rrpp';

export type RrppLink = {
  id: string;
  eventId: string;
  name: string;
  code: string;
  active?: boolean;
  createdAt?: any;
};

/** Código en mayúsculas, solo letras sin acento, números y guion; de 2 a 20. */
export function normalizarCodigo(bruto: unknown): string {
  const s = String(bruto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .replace(/^-+|-+$/g, '')
    .slice(0, 20);
  return s.length >= 2 ? s : '';
}

/** Propone un código a partir del nombre: «Juli Pérez» → «JULIPEREZ». */
export function sugerirCodigo(nombre: string, usados: string[] = []): string {
  const base = normalizarCodigo(String(nombre || '').replace(/\s+/g, '')).slice(0, 12) || 'RRPP';
  const tomados = new Set(usados.map((c) => c.toUpperCase()));
  if (!tomados.has(base)) return base;
  for (let i = 2; i < 100; i++) {
    const cand = `${base}${i}`;
    if (!tomados.has(cand)) return cand;
  }
  return `${base}${Date.now() % 1000}`;
}

/** El link que comparte el relacionista. `eventoPath` sale de eventPath(). */
export function linkRrpp(origen: string, eventoPath: string, code: string): string {
  const base = String(origen || '').replace(/\/+$/, '');
  return `${base}${eventoPath}?${PARAM_RRPP}=${encodeURIComponent(code)}`;
}

/** Del path /evento/nombre-del-evento-<id> saca el id (mismo criterio que resolveEventId). */
export function eventoDelPath(pathname: string): string {
  const m = String(pathname || '').match(/^\/evento\/([^/?#]+)/);
  if (!m) return '';
  const partes = m[1].split('-');
  return partes[partes.length - 1] || '';
}

/** Corre una vez al abrir la app. Silenciosa: si algo falla, la compra sigue. */
export function capturarRrpp(): void {
  try {
    const code = normalizarCodigo(new URLSearchParams(window.location.search).get(PARAM_RRPP));
    if (!code) return;
    const eventId = eventoDelPath(window.location.pathname);
    const previo = JSON.parse(sessionStorage.getItem(CLAVE) || '{}');
    const mapa: Record<string, { code: string; at: string }> =
      previo && typeof previo === 'object' && !Array.isArray(previo) ? previo : {};
    // Sin evento en la URL (link a la cartelera, por ejemplo) se guarda bajo '*':
    // vale para el primer evento que compre en esta sesión, si no tiene uno propio.
    mapa[eventId || '*'] = { code, at: new Date().toISOString() };
    sessionStorage.setItem(CLAVE, JSON.stringify(mapa));
  } catch {
    /* medir no puede romper nada */
  }
}

/** El código que corresponde a este evento, o null. */
export function leerRrpp(eventId: string): string | null {
  try {
    const mapa = JSON.parse(sessionStorage.getItem(CLAVE) || '{}') || {};
    const v = mapa[eventId] || mapa['*'];
    return v?.code ? normalizarCodigo(v.code) || null : null;
  } catch {
    return null;
  }
}

// ----------------------------------------------------------------------------
// Resumen por persona para el panel
// ----------------------------------------------------------------------------

export type FilaRrpp = {
  id: string;
  name: string;
  code: string;
  active: boolean;
  entradas: number;
  ordenes: number;
  recaudado: number;
};

/**
 * Cuenta sobre las ENTRADAS, igual que el resto del panel: una entrada devuelta
 * o cancelada deja de contar y las cortesías no cuentan nunca. Recaudado es la
 * suma del precio de cada entrada, el mismo criterio que «Recaudado» del resumen.
 * Si una entrada vieja no trae el código, se toma el de su orden.
 */
export function resumenRrpp(
  links: RrppLink[],
  tickets: Array<{ orderId?: string; rrppCode?: string; status?: string; isCourtesy?: boolean; price?: number }>,
  orders: Array<{ id: string; rrpp?: { code?: string } | null; rrppCode?: string }>,
): { filas: FilaRrpp[]; sinLink: { entradas: number; recaudado: number } } {
  const codigoDeOrden = new Map<string, string>();
  for (const o of orders) {
    const c = normalizarCodigo(o.rrpp?.code || o.rrppCode);
    if (c) codigoDeOrden.set(o.id, c);
  }

  const porCodigo = new Map<string, FilaRrpp>();
  for (const l of links) {
    const code = normalizarCodigo(l.code);
    if (!code) continue;
    porCodigo.set(code, {
      id: l.id, name: l.name, code, active: l.active !== false,
      entradas: 0, ordenes: 0, recaudado: 0,
    });
  }

  const ordenesPorCodigo = new Map<string, Set<string>>();
  const sinLink = { entradas: 0, recaudado: 0 };

  for (const t of tickets) {
    if (t.isCourtesy) continue;
    if (t.status === 'refunded' || t.status === 'cancelled') continue;
    const code = normalizarCodigo(t.rrppCode) || (t.orderId ? codigoDeOrden.get(t.orderId) : '') || '';
    const precio = Number(t.price) || 0;
    const fila = code ? porCodigo.get(code) : undefined;
    if (!fila) {
      sinLink.entradas += 1;
      sinLink.recaudado += precio;
      continue;
    }
    fila.entradas += 1;
    fila.recaudado += precio;
    if (t.orderId) {
      const set = ordenesPorCodigo.get(code) || new Set<string>();
      set.add(t.orderId);
      ordenesPorCodigo.set(code, set);
    }
  }
  for (const [code, set] of ordenesPorCodigo) {
    const f = porCodigo.get(code);
    if (f) f.ordenes = set.size;
  }

  const filas = [...porCodigo.values()].sort(
    (a, b) => b.entradas - a.entradas || b.recaudado - a.recaudado || a.name.localeCompare(b.name),
  );
  return { filas, sinLink };
}
