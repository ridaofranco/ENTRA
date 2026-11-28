// /api/wallet/* — la entrada en la billetera del celular. Entra por api/lead.ts (Vercel
// no admite más de 12 funciones) con la ruta de vercel.json. Ver api/_wallet.ts.
//
//   GET  /api/wallet/estado                       { google, apple }: qué botones mostrar
//   GET  /api/wallet/google?t=<qrCode>&lang=es    arma la entrada en Google y redirige a «Guardar»
//   GET  /api/wallet/apple?t=<qrCode>&lang=es     devuelve el .pkpass para Apple Wallet
//   POST /api/wallet/actualizar                   (interno, con x-internal-secret) corrige las
//        { event_id } o { ticket_ids: [] }        entradas ya guardadas después de un cambio
//
//   Servicio web de Apple (webServiceURL = https://www.entratickets.com/api/wallet/apple):
//   POST   /api/wallet/apple/v1/devices/<dispositivo>/registrations/<passTypeId>/<serie>
//   DELETE /api/wallet/apple/v1/devices/<dispositivo>/registrations/<passTypeId>/<serie>
//   GET    /api/wallet/apple/v1/devices/<dispositivo>/registrations/<passTypeId>?passesUpdatedSince=<marca>
//   GET    /api/wallet/apple/v1/passes/<passTypeId>/<serie>
//   POST   /api/wallet/apple/v1/log
//
// Con los interruptores apagados (ENTRA_WALLET_GOOGLE / ENTRA_WALLET_APPLE distintos
// de "1"), todo esto contesta 404 y no toca nada.
//
// FIRESTORE: usa dos colecciones NUEVAS, solo desde el servidor (Admin SDK; las reglas
// no se tocan y el navegador no puede leerlas ni escribirlas):
//   wallet_apple_registros  qué celular guardó qué entrada (para avisarle los cambios)
//   wallet_cambios          cuándo cambió por última vez cada ticket (lo marca /actualizar)
// No se agrega ningún campo a `tickets`, `events` ni `orders`.
import { createHash } from "node:crypto";
import { getAdminDb } from "./_lib/firebaseAdmin.js";
import { frenado } from "./_rate-limit.js";
import {
  TEXTOS, BASE_PUBLICA, idiomaWallet, leerDatosEntrada, tokenValido, partirSerie,
  googleWalletPrendido, appleWalletPrendido, type DatosEntrada,
} from "./_wallet.js";
import { linkGoogleWallet, actualizarEnGoogle } from "./_wallet-google.js";
import { leerFirmante, armarPassJson, armarPkpass, claveCorrecta, avisarCambio } from "./_wallet-apple.js";

const WEB_SERVICE = `${BASE_PUBLICA}/api/wallet/apple`;
const ID_FIRESTORE = /^[A-Za-z0-9]{10,40}$/;

export function esPedidoWallet(req: any): boolean {
  return req?.query?.__wallet !== undefined || /^\/api\/wallet(\/|\?|$)/.test(String(req?.url ?? ""));
}

function rutaDe(req: any): string {
  const url = String(req.url ?? "");
  const m = url.match(/^\/api\/wallet\/?([^?#]*)/);
  const q = req.query?.__wallet;
  const crudo = m ? m[1] : Array.isArray(q) ? q.join("/") : String(q ?? "");
  return crudo.replace(/\/+$/, "");
}

function parametro(req: any, k: string): string | undefined {
  const v = req.query?.[k];
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return v[0];
  const url = String(req.url ?? ""), i = url.indexOf("?");
  return i >= 0 ? new URLSearchParams(url.slice(i + 1)).get(k) ?? undefined : undefined;
}

const cuerpo = (req: any) => (typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {}));

/** Página chica para cuando algo falla: nunca una pantalla en blanco ni un JSON. */
function pagina(res: any, status: number, idioma: string, titulo: string, textoHtml: string) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).send(`<!doctype html><html lang="${idioma}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${titulo} | ENTRÁ</title></head>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0C0C0E;color:#fff;font-family:Jost,'Helvetica Neue',Arial,sans-serif;padding:24px;box-sizing:border-box">
<div style="max-width:420px;text-align:center"><p style="font-weight:900;letter-spacing:.2em;font-size:13px;margin:0 0 18px">ENTR<span style="color:#FF5C00">Á</span></p>
<h1 style="font-size:22px;margin:0 0 10px">${titulo}</h1><p style="color:#A1A1AA;line-height:1.6;margin:0">${textoHtml}</p></div></body></html>`);
}

export async function manejarWallet(req: any, res: any): Promise<void> {
  const ruta = rutaDe(req);
  // Con los dos interruptores apagados no existe nada de esto: 404 en todas las rutas
  // (la pantalla lee el 404 de /estado como «sin botones»).
  if (!googleWalletPrendido() && !appleWalletPrendido()) return res.status(404).json({ error: "not_found" });
  try {
    // Qué botones mostrar en «Mis entradas»: un solo interruptor manda en el mail y en
    // la pantalla, sin variables nuevas en el frente.
    if (ruta === "estado") {
      res.setHeader("Cache-Control", "public, max-age=300");
      return res.status(200).json({ google: googleWalletPrendido(), apple: appleWalletPrendido() });
    }
    if (ruta === "google") return await botonGoogle(req, res);
    if (ruta === "apple") return await botonApple(req, res);
    if (ruta.startsWith("apple/v1/")) return await servicioApple(req, res, ruta.slice("apple/v1/".length));
    if (ruta === "actualizar") return await actualizar(req, res);
    return res.status(404).json({ error: "not_found" });
  } catch (e) {
    console.error("[wallet]", ruta, String(e));
    if (ruta === "google" || ruta === "apple") {
      const idioma = idiomaWallet(parametro(req, "lang"));
      return pagina(res, 502, idioma, TEXTOS[idioma].errorTitulo, TEXTOS[idioma].errorTexto);
    }
    return res.status(500).json({ error: "error_interno" });
  }
}

// ── Botones ──

async function datosDelBoton(req: any, res: any): Promise<DatosEntrada | null> {
  const idioma = idiomaWallet(parametro(req, "lang"));
  const tx = TEXTOS[idioma];
  const t = parametro(req, "t");
  if (!tokenValido(t)) { pagina(res, 400, idioma, tx.errorTitulo, tx.errorTexto); return null; }
  const d = await leerDatosEntrada(getAdminDb(), { token: t }, idioma);
  if (!d || d.anulado) { pagina(res, 404, idioma, tx.errorTitulo, d?.anulado ? tx.anulado : tx.errorTexto); return null; }
  return d;
}

async function botonGoogle(req: any, res: any) {
  if (!googleWalletPrendido()) return res.status(404).json({ error: "not_found" });
  // Una entrada se agrega una vez; esto frena a quien recorra códigos o martille la API de Google.
  if (frenado(req, res, "wallet-google", 20, 60_000)) return;
  const d = await datosDelBoton(req, res);
  if (!d) return;
  const link = await linkGoogleWallet(d);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.statusCode = 302;
  res.setHeader("Location", link);
  return res.end();
}

function pkpassDe(d: DatosEntrada): Buffer {
  const f = leerFirmante();
  const json = armarPassJson(d, { passTypeId: f.passTypeId, teamId: f.teamId, secreto: f.secreto, webServiceURL: WEB_SERVICE });
  return armarPkpass(json, f);
}

function mandarPkpass(res: any, archivo: Buffer) {
  res.setHeader("Content-Type", "application/vnd.apple.pkpass");
  res.setHeader("Content-Disposition", `attachment; filename="entrada.pkpass"`);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Last-Modified", new Date().toUTCString());
  return res.status(200).send(archivo);
}

async function botonApple(req: any, res: any) {
  if (!appleWalletPrendido()) return res.status(404).json({ error: "not_found" });
  if (frenado(req, res, "wallet-apple", 20, 60_000)) return;
  const d = await datosDelBoton(req, res);
  if (!d) return;
  return mandarPkpass(res, pkpassDe(d));
}

// ── Servicio web de Apple ──

/** Id del documento de registro: uno por celular + entrada. */
const idRegistro = (dispositivo: string, ptid: string, serie: string) =>
  createHash("sha256").update(`${dispositivo}|${ptid}|${serie}`).digest("hex").slice(0, 40);

async function servicioApple(req: any, res: any, resto: string) {
  if (!appleWalletPrendido()) return res.status(404).end();
  const f = leerFirmante();
  const partes = resto.split("/").map((p) => decodeURIComponent(p));
  const db = getAdminDb();

  // POST /v1/log: Apple manda acá los errores que ve el celular. Solo se anotan.
  if (partes[0] === "log") {
    const body = cuerpo(req);
    console.warn("[wallet apple log]", JSON.stringify(body?.logs ?? body).slice(0, 2000));
    return res.status(200).end();
  }

  // GET /v1/passes/<passTypeId>/<serie>: la versión nueva de una entrada.
  if (partes[0] === "passes" && partes.length === 3 && req.method === "GET") {
    const [, ptid, serie] = partes;
    if (ptid !== f.passTypeId || !partirSerie(serie)) return res.status(404).end();
    if (!claveCorrecta(req.headers?.authorization, serie, f.secreto)) return res.status(401).end();
    const d = await leerDatosEntrada(db, { serie });
    if (!d) return res.status(404).end();
    return mandarPkpass(res, pkpassDe(d));
  }

  // /v1/devices/<dispositivo>/registrations/<passTypeId>[/<serie>]
  if (partes[0] === "devices" && partes[2] === "registrations") {
    const dispositivo = partes[1], ptid = partes[3], serie = partes[4];
    if (!dispositivo || dispositivo.length > 128 || ptid !== f.passTypeId) return res.status(404).end();
    const registros = db.collection("wallet_apple_registros");

    // Lista de entradas de este celular que cambiaron desde la última vez.
    if (!serie && req.method === "GET") {
      const desde = Number(parametro(req, "passesUpdatedSince") ?? 0) || 0;
      const snap = await registros.where("deviceLibraryId", "==", dispositivo).where("passTypeId", "==", ptid).limit(500).get();
      const series: string[] = snap.docs.map((x: any) => String(x.data().serie));
      if (!series.length) return res.status(204).end();
      const cambios = await ultimoCambio(db, series);
      const cambiadas = series.filter((s) => (cambios.get(s) ?? 0) > desde);
      if (!cambiadas.length) return res.status(204).end();
      const marca = Math.max(...cambiadas.map((s) => cambios.get(s) ?? 0));
      return res.status(200).json({ serialNumbers: cambiadas, lastUpdated: String(marca) });
    }

    const p = partirSerie(serie);
    if (!serie || !p) return res.status(404).end();
    if (!claveCorrecta(req.headers?.authorization, serie, f.secreto)) return res.status(401).end();
    const ref = registros.doc(idRegistro(dispositivo, ptid, serie));

    if (req.method === "POST") {
      const pushToken = String(cuerpo(req)?.pushToken ?? "");
      if (!/^[0-9a-f]{20,200}$/i.test(pushToken)) return res.status(400).end();
      const ya = (await ref.get()).exists;
      await ref.set({
        deviceLibraryId: dispositivo, passTypeId: ptid, serie, ticketId: p.ticketId,
        pushToken, updatedAt: new Date().toISOString(),
      });
      return res.status(ya ? 200 : 201).end();
    }

    if (req.method === "DELETE") {
      await ref.delete();
      return res.status(200).end();
    }
  }
  return res.status(404).end();
}

/** Segundos (epoch) del último cambio de cada entrada: lo que marcó /actualizar
 *  (anulada, cambio de hora o de lugar) o el momento en que se transfirió. */
async function ultimoCambio(db: any, series: string[]): Promise<Map<string, number>> {
  const m = new Map<string, number>();
  const seg = (v: any) => {
    const d = v?.toDate ? v.toDate() : typeof v === "string" ? new Date(v) : null;
    return d && !Number.isNaN(d.getTime()) ? Math.floor(d.getTime() / 1000) : 0;
  };
  await Promise.all(series.map(async (s) => {
    const p = partirSerie(s);
    if (!p) return;
    const [tk, cambio] = await Promise.all([
      db.collection("tickets").doc(p.ticketId).get(),
      db.collection("wallet_cambios").doc(p.ticketId).get(),
    ]);
    m.set(s, Math.max(seg(tk.exists ? tk.data()?.transferredAt : null), seg(cambio.exists ? cambio.data()?.cambiadoAt : null)));
  }));
  return m;
}

// ── Corregir entradas ya guardadas (interno) ──
// Se llama después de cancelar una entrada o un evento, o de cambiarle la hora o el
// lugar. Google se corrige directo; a Apple se le avisa y el celular pide la nueva.
// TODAVÍA NO LO LLAMA NADIE: falta engancharlo al panel (ver PARA-FRANCO/entra-wallet).

async function actualizar(req: any, res: any) {
  if (req.method !== "POST") return res.status(405).json({ error: "method_not_allowed" });
  const secretos = [process.env.INTERNAL_API_SECRET, process.env.CRON_SECRET].filter(Boolean);
  const enviado = req.headers?.["x-internal-secret"];
  if (!enviado || !secretos.some((s) => s === enviado)) return res.status(401).json({ error: "unauthorized" });
  if (!googleWalletPrendido() && !appleWalletPrendido()) return res.status(200).json({ status: "apagado" });

  const body = cuerpo(req);
  const db = getAdminDb();
  let ids: string[] = Array.isArray(body.ticket_ids) ? body.ticket_ids.filter((x: unknown) => typeof x === "string" && ID_FIRESTORE.test(x)) : [];
  if (!ids.length && typeof body.event_id === "string" && ID_FIRESTORE.test(body.event_id)) {
    const snap = await db.collection("tickets").where("eventId", "==", body.event_id).limit(5000).get();
    ids = snap.docs.map((x: any) => x.id);
  }
  ids = ids.slice(0, 5000);
  const salida = { google: { ok: 0, no_guardados: 0, errores: 0 }, apple: { avisos: 0, invalidos: 0 } };

  if (googleWalletPrendido()) {
    for (const id of ids) {
      try {
        const tk = await db.collection("tickets").doc(id).get();
        const qr = tk.exists ? String(tk.data()?.qrCode ?? "") : "";
        if (!qr) continue;
        const d = await leerDatosEntrada(db, { token: qr });
        if (!d) continue;
        (await actualizarEnGoogle(d)) === "ok" ? salida.google.ok++ : salida.google.no_guardados++;
      } catch (e) { salida.google.errores++; console.error("[wallet actualizar google]", id, String(e)); }
    }
  }

  if (appleWalletPrendido() && ids.length) {
    const ahora = new Date().toISOString();
    for (let i = 0; i < ids.length; i += 450) {
      const lote = db.batch();
      for (const id of ids.slice(i, i + 450)) lote.set(db.collection("wallet_cambios").doc(id), { cambiadoAt: ahora });
      await lote.commit();
    }
    const tokens = new Set<string>();
    const refsPorToken = new Map<string, any[]>();
    for (let i = 0; i < ids.length; i += 30) {
      const snap = await db.collection("wallet_apple_registros").where("ticketId", "in", ids.slice(i, i + 30)).get();
      for (const r of snap.docs) {
        const pt = String(r.data().pushToken);
        tokens.add(pt);
        refsPorToken.set(pt, [...(refsPorToken.get(pt) ?? []), r.ref]);
      }
    }
    const r = await avisarCambio([...tokens], leerFirmante());
    salida.apple.avisos = r.ok; salida.apple.invalidos = r.invalidos.length;
    for (const pt of r.invalidos) for (const ref of refsPorToken.get(pt) ?? []) await ref.delete().catch(() => {});
  }
  return res.status(200).json({ status: "ok", tickets: ids.length, ...salida });
}
