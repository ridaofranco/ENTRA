// /api/lead — el puente de ENTRÁ hacia el receptor único del ecosistema.
//
// POR QUÉ EXISTE (7/9/2026): la página de contacto de ENTRÁ tenía un formulario
// que NO HACÍA NADA. Sin `onSubmit`, sin `name` en los campos, sin destino: la
// persona escribía, apretaba "Enviar Mensaje" y el mensaje no llegaba a ningún
// lado. Peor que no tener formulario, porque aparenta funcionar.
//
// NO ESTRENA CIRCUITO, y es a propósito: reenvía al mismo receptor que usan
// somosder.ar, PASE, LABURO y HITO, así el lead cae en la misma lista
// (public.web_leads), avisa a contacto@ con [ENTRA] adelante del asunto, y la
// confirmación le llega al cliente CON LA MARCA ENTRÁ, no con la de DER.
//
// ⚠️ POR QUÉ UN PUENTE Y NO UN FETCH DIRECTO DESDE EL NAVEGADOR: el receptor no
// manda cabeceras de CORS, así que el navegador bloquearía el POST. Server a
// server no hay CORS que valga.
//
// ⚠️ ESTA ES LA FUNCIÓN NÚMERO 12 DE 12. El plan de Vercel permite 12 funciones
// serverless y con 13 el deploy queda en ERROR sin ningún error de código. Si
// hace falta una más, hay que mirar primero si algo de `api/` no es un endpoint
// de verdad: Vercel ignora todo lo que empieza con guión bajo.
import { frenado } from './_rate-limit.js';
import { filaOrigen } from './_origen.js';
import { Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from './_lib/firebaseAdmin.js';
import { verificarBaja, claveBaja } from './_carrito.js';

// ⚠️ CON www. El dominio pelado devuelve un 308 hacia `www.somosder.ar` y ese
// salto no sobrevive adentro de la función: el reenvío falla entero.
const DESTINO = 'https://www.somosder.ar/api/lead';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default async function handler(req: any, res: any) {
  // /baja-avisos (vercel.json lo reescribe acá con ?accion=baja): el link de
  // «date de baja» del aviso de compra sin terminar. Va en esta función porque
  // el proyecto ya está en 12 de 12 y una función nueva rompería el deploy.
  if (req.query?.accion === 'baja') return baja(req, res);

  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });

  const body = typeof req.body === 'string' ? safeParse(req.body) : req.body;
  if (!body || typeof body !== 'object') return res.status(400).json({ error: 'bad_request' });

  // Honeypot: campo invisible que una persona nunca completa.
  if (String((body as any).sitio || '').trim() !== '') return res.status(200).json({ ok: true });

  const name = String((body as any).name || '').trim().slice(0, 120);
  const email = String((body as any).email || '').trim().slice(0, 200);
  const asunto = String((body as any).asunto || '').trim().slice(0, 200);
  const mensaje = String((body as any).mensaje || '').trim().slice(0, 2000);

  if (!name || !EMAIL_RE.test(email) || !mensaje) {
    return res.status(422).json({ error: 'faltan_datos' });
  }

  // ⚠️ EL FRENO VA DESPUÉS DE VALIDAR. Lo que hay que proteger es el reenvío, que
  // es lo que cuesta (dos mails y una fila); un pedido incompleto no cuesta nada.
  // Con el freno arriba, quien se equivoca tres veces al escribir su mail queda
  // bloqueado un minuto por haber tipeado mal.
  if (frenado(req, res, 'lead', 5, 60_000)) return;
  if (frenado(req, res, 'lead:hora', 20, 3_600_000)) return;

  try {
    // ⚠️ 25 SEGUNDOS: el destino tarda ~11s porque manda DOS mails y escribe en la
    // base antes de contestar. Con un timeout corto esto aborta justo antes de que
    // llegue la respuesta y la persona ve un error con el formulario lleno.
    const ctrl = new AbortController();
    const reloj = setTimeout(() => ctrl.abort(), 25_000);

    const r = await fetch(DESTINO, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        // ⚠️ ORIGEN FIJO, del lado del servidor: define el asunto del aviso Y la
        // marca con la que se le contesta al cliente. No se toma del pedido, así
        // ninguna landing puede hacerse pasar por otra.
        origen: 'ENTRA',
        kind: 'contacto',
        lang: 'es',
        name,
        email,
        phone: String((body as any).phone || '').trim(),
        page: 'entratickets.com/contacto',
        fields: [
          ...(asunto ? [{ label: 'Asunto', value: asunto }] : []),
          { label: 'Mensaje', value: mensaje },
          // De dónde vino la persona (cookie `der_o`, ver _origen.ts). Va solo al aviso
          // interno y a la base: el receptor no pone `fields` en la confirmación al cliente.
          filaOrigen(req),
        ],
      }),
      signal: ctrl.signal,
    });
    clearTimeout(reloj);

    if (!r.ok) return res.status(502).json({ error: 'destino_rechazo', status: r.status });
    return res.status(200).json({ ok: true });
  } catch {
    return res.status(502).json({ error: 'destino_no_responde' });
  }
}

function safeParse(s: string): unknown {
  try { return JSON.parse(s); } catch { return null; }
}

// ── Baja de los avisos de compra sin terminar ─────────────────────────────────
// GET: la persona tocó el link del mail y ve una página que le confirma la baja.
// POST: el botón «Anular suscripción» de Gmail (List-Unsubscribe-Post), sin página.
// El link va firmado (api/_carrito.ts): nadie puede dar de baja un mail ajeno
// armando la dirección a mano. Se guarda el hash del mail, no el mail.
async function baja(req: any, res: any) {
  if (frenado(req, res, 'baja-avisos', 20)) return;
  const secreto = process.env.AVISO_CARRITO_SECRETO || process.env.INTERNAL_API_SECRET || '';
  const email = verificarBaja(req.query?.e, req.query?.t, secreto);
  let ok = false;
  if (email) {
    try {
      await getAdminDb().collection('avisos_baja').doc(claveBaja(email)).set(
        { tipo: 'carrito', creadoEn: Timestamp.now() },
        { merge: true },
      );
      ok = true;
    } catch (e) {
      console.error('[baja-avisos] no se pudo guardar:', e instanceof Error ? e.message : String(e));
    }
  }
  if (req.method === 'POST') return res.status(ok ? 200 : 400).json({ ok });
  const titulo = ok ? 'Listo, no te vamos a mandar más avisos' : 'No pudimos procesar la baja';
  const texto = ok
    ? 'No vas a recibir más mails de ENTRÁ sobre compras que quedaron sin terminar. Las entradas que compres te siguen llegando por mail como siempre.'
    : 'El link está incompleto o venció. Escribinos a tuticket@entratickets.com y te damos de baja a mano.';
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-Robots-Tag', 'noindex');
  return res.status(ok ? 200 : 400).send(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${titulo} · ENTRÁ</title></head>
<body style="margin:0;background:#0a0a0a;color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
<main style="max-width:560px;margin:0 auto;padding:72px 24px;">
<p style="margin:0;font-size:12px;letter-spacing:3px;font-weight:800;color:#FF5C00;">ENTRÁ</p>
<h1 style="margin:16px 0 0;font-size:28px;line-height:1.2;">${titulo}</h1>
<p style="margin:16px 0 0;font-size:16px;line-height:1.6;color:#a1a1aa;">${texto}</p>
<p style="margin:32px 0 0;"><a href="/" style="color:#FF5C00;font-weight:700;text-decoration:none;">Ir a entratickets.com</a></p>
</main></body></html>`);
}
