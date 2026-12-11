// Empieza con guion bajo: Vercel no lo cuenta como función (ENTRÁ ya usa las 12 del plan).
// Sin imports a propósito, para poder probarlo solo (scripts/pruebas/rrpp.test.mjs).

/**
 * CÓDIGO DE RRPP (ver src/lib/rrpp.ts). Igual que el origen: informativo, no
 * toca precio, stock ni permisos. Se acepta solo un código corto con letras,
 * números y guion, y después se busca en `rrpp_links` del MISMO evento. Si no
 * existe, está pausado o la búsqueda falla, la compra sigue sin código.
 */
export function saneaCodigoRrpp(bruto: unknown): string {
  const s = String(bruto ?? '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20);
  return s.length >= 2 ? s : '';
}

export async function buscarRrpp(
  db: any,
  eventId: string,
  bruto: unknown,
): Promise<{ id: string; code: string; name: string } | null> {
  const code = saneaCodigoRrpp(bruto);
  if (!code) return null;
  try {
    const q = await db.collection('rrpp_links')
      .where('eventId', '==', eventId)
      .where('code', '==', code)
      .limit(1).get();
    if (q.empty) return null;
    const d = q.docs[0];
    const r = d.data() as any;
    if (r.active === false) return null;
    return { id: d.id, code, name: String(r.name || '').replace(/[<>]/g, '').slice(0, 80) };
  } catch (e: any) {
    console.error('[create-payment] rrpp: no se pudo leer el código', e?.message || e);
    return null;
  }
}
