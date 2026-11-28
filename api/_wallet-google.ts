// GOOGLE WALLET: la entrada de evento («Event ticket») de Google. Copia de la de PASE
// (repo pase, api/_wallet-google.ts), con ids propios de ENTRÁ.
// Documentación: developers.google.com/wallet/tickets/events
//
// Cómo se arma:
//   · Una CLASE por evento: nombre, lugar, fecha, logo de ENTRÁ y foto del evento.
//     id = <issuerId>.entra-ev-<id del evento>
//   · Un OBJETO por entrada: nombre, tipo de entrada y el QR, que es el mismo qrCode
//     que valida la puerta. id = <issuerId>.entra-<número de serie>
//     (serie = id del ticket + huella del qrCode: una entrada transferida es otro objeto).
//   · Los prefijos «entra-» no chocan con los de PASE («pase-»), que usa el mismo emisor.
//   · Clase y objeto se crean o se actualizan por la API REST antes de armar el link,
//     y el link lleva un JWT corto que solo nombra el objeto (Google recomienda no
//     pasar de 1800 caracteres en el JWT).
//
// Credenciales (variables de entorno, nunca en el repo):
//   GOOGLE_WALLET_ISSUER_ID     el número de emisor (el mismo de PASE)
//   GOOGLE_WALLET_CREDENCIALES  el JSON de la clave de la cuenta de servicio, en base64
//
// Mientras la cuenta de emisor esté en «modo de prueba», Google solo deja guardar la
// entrada a los usuarios de prueba de la consola, y sale con «[TEST ONLY]».
import { createSign } from "node:crypto";
import { TEXTOS, LOCALE, BASE_PUBLICA, FONDO_ENTRA, isoBuenosAires, fechaLegible, type DatosEntrada } from "./_wallet.js";

const API = "https://walletobjects.googleapis.com/walletobjects/v1";
const ORIGENES = ["https://www.entratickets.com", "https://entratickets.com"];

type Cuenta = { client_email: string; private_key: string };

export function leerCuenta(): Cuenta {
  const crudo = (process.env.GOOGLE_WALLET_CREDENCIALES ?? "").trim();
  const json = crudo.startsWith("{") ? crudo : Buffer.from(crudo, "base64").toString("utf8");
  const c = JSON.parse(json);
  if (!c?.client_email || !c?.private_key) throw new Error("google_wallet_credenciales_invalidas");
  return { client_email: c.client_email, private_key: String(c.private_key).replace(/\\n/g, "\n") };
}

const issuer = () => (process.env.GOOGLE_WALLET_ISSUER_ID ?? "").trim();

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");

/** JWT firmado con RS256 (la clave privada de la cuenta de servicio). */
export function firmarJwt(claims: Record<string, unknown>, clavePem: string): string {
  const cab = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const cuerpo = b64url(JSON.stringify(claims));
  const firma = createSign("RSA-SHA256").update(`${cab}.${cuerpo}`).sign(clavePem);
  return `${cab}.${cuerpo}.${b64url(firma)}`;
}

// ── Token de acceso a la API (OAuth 2.0 de cuenta de servicio) ──
let cacheToken: { valor: string; vence: number } | null = null;

export async function tokenDeAcceso(c: Cuenta): Promise<string> {
  if (cacheToken && cacheToken.vence > Date.now() + 60_000) return cacheToken.valor;
  const ahora = Math.floor(Date.now() / 1000);
  const afirmacion = firmarJwt({
    iss: c.client_email, scope: "https://www.googleapis.com/auth/wallet_object.issuer",
    aud: "https://oauth2.googleapis.com/token", iat: ahora, exp: ahora + 3600,
  }, c.private_key);
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: afirmacion }),
  });
  if (!r.ok) throw new Error(`google_oauth_${r.status}: ${(await r.text()).slice(0, 300)}`);
  const j = await r.json() as { access_token: string; expires_in: number };
  cacheToken = { valor: j.access_token, vence: Date.now() + j.expires_in * 1000 };
  return j.access_token;
}

// ── Armado de clase y objeto (funciones puras: se prueban sin cuenta) ──

const texto = (valor: string, d: DatosEntrada) => ({ defaultValue: { language: LOCALE[d.idioma], value: valor } });

/** Solo letras, números, punto, guion y guion bajo: lo que acepta Google en los ids. */
const idSeguro = (s: string) => s.replace(/[^A-Za-z0-9._-]/g, "");

export const idClase = (d: DatosEntrada, iss = issuer()) => `${iss}.entra-ev-${idSeguro(d.eventoId)}`;
export const idObjeto = (d: DatosEntrada, iss = issuer()) => `${iss}.entra-${idSeguro(d.serie)}`;

export function armarClase(d: DatosEntrada, iss = issuer()) {
  const tx = TEXTOS[d.idioma];
  return {
    id: idClase(d, iss),
    issuerName: "ENTRÁ",
    reviewStatus: "UNDER_REVIEW",
    eventId: idSeguro(d.eventoId),
    eventName: texto(d.evento, d),
    ...(d.lugar || d.direccion ? {
      venue: {
        name: texto(d.lugar || d.direccion, d),
        address: texto(d.direccion || d.lugar, d),
      },
    } : {}),
    // Con la hora a confirmar, la fecha va solo en el texto (Google pide fecha y hora).
    ...(d.inicio && !d.sinHora ? { dateTime: { start: isoBuenosAires(d.inicio) } } : {}),
    logo: { sourceUri: { uri: `${BASE_PUBLICA}/wallet/entra-icono-660.png` }, contentDescription: texto("ENTRÁ", d) },
    ...(d.imagenUrl ? { heroImage: { sourceUri: { uri: d.imagenUrl }, contentDescription: texto(d.evento, d) } } : {}),
    hexBackgroundColor: FONDO_ENTRA,
    // Una entrada = una persona. Que no se pueda pasar a otra cuenta de Google.
    multipleDevicesAndHoldersAllowedStatus: "ONE_USER_ALL_DEVICES",
    textModulesData: [
      { id: "entrada_personal", header: tx.entrada, body: tx.personal },
      ...(d.organizador ? [{ id: "organiza", header: tx.organiza, body: d.organizador }] : []),
    ],
  };
}

export function armarObjeto(d: DatosEntrada, iss = issuer()) {
  const tx = TEXTOS[d.idioma];
  return {
    id: idObjeto(d, iss),
    classId: idClase(d, iss),
    state: d.anulado ? "INACTIVE" : "ACTIVE",
    ticketHolderName: d.nombre || "-",
    ticketType: texto(d.categoria, d),
    hexBackgroundColor: FONDO_ENTRA,
    // EL MISMO qrCode que valida la puerta. Nada nuevo que validar.
    ...(d.token ? { barcode: { type: "QR_CODE", value: d.token } } : {}),
    textModulesData: [
      ...(d.inicio ? [{ id: "fecha", header: tx.fecha, body: fechaLegible(d.inicio, d.idioma, d.sinHora) }] : []),
      ...(d.anulado ? [{ id: "anulado", header: "ENTRÁ", body: tx.anulado }] : []),
    ],
    linksModuleData: { uris: [{ id: "ver_entradas", uri: d.linkEntradas, description: tx.verEntradas }] },
  };
}

/** El JWT del link «Agregar a Google Wallet»: solo nombra el objeto, que ya existe. */
export function jwtGuardar(d: DatosEntrada, c: Cuenta, iss = issuer()): string {
  return firmarJwt({
    iss: c.client_email, aud: "google", typ: "savetowallet",
    iat: Math.floor(Date.now() / 1000),
    origins: ORIGENES,
    payload: { eventTicketObjects: [{ id: idObjeto(d, iss) }] },
  }, c.private_key);
}

// ── API REST ──

export async function pedir(token: string, metodo: string, ruta: string, cuerpo?: unknown): Promise<{ status: number; json: any }> {
  const r = await fetch(`${API}/${ruta}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    signal: AbortSignal.timeout(8000),
  });
  const json = await r.json().catch(() => null);
  return { status: r.status, json };
}

/** Crea el recurso si no existe; si existe, lo pisa con los datos de ahora. */
async function crearOActualizar(token: string, recurso: "eventTicketClass" | "eventTicketObject", cuerpo: { id: string }) {
  const alta = await pedir(token, "POST", recurso, cuerpo);
  if (alta.status === 200) return;
  if (alta.status !== 409) throw new Error(`google_${recurso}_alta_${alta.status}: ${JSON.stringify(alta.json)?.slice(0, 300)}`);
  const cambio = await pedir(token, "PUT", `${recurso}/${encodeURIComponent(cuerpo.id)}`, cuerpo);
  if (cambio.status !== 200) throw new Error(`google_${recurso}_cambio_${cambio.status}: ${JSON.stringify(cambio.json)?.slice(0, 300)}`);
}

/** Deja clase y objeto al día en Google y devuelve el link para guardar la entrada. */
export async function linkGoogleWallet(d: DatosEntrada): Promise<string> {
  const c = leerCuenta();
  const tk = await tokenDeAcceso(c);
  await crearOActualizar(tk, "eventTicketClass", armarClase(d));
  await crearOActualizar(tk, "eventTicketObject", armarObjeto(d));
  return `https://pay.google.com/gp/v/save/${jwtGuardar(d, c)}`;
}

/**
 * Corrige en Google una entrada ya guardada (anulada, cambio de hora o de lugar).
 * Si la persona nunca la guardó, Google contesta 404 y no pasa nada.
 */
export async function actualizarEnGoogle(d: DatosEntrada): Promise<"ok" | "no_guardado"> {
  const c = leerCuenta();
  const tk = await tokenDeAcceso(c);
  const obj = armarObjeto(d);
  const r = await pedir(tk, "PUT", `eventTicketObject/${encodeURIComponent(obj.id)}`, obj);
  if (r.status === 404) return "no_guardado";
  if (r.status !== 200) throw new Error(`google_actualizar_${r.status}: ${JSON.stringify(r.json)?.slice(0, 300)}`);
  await crearOActualizar(tk, "eventTicketClass", armarClase(d));
  return "ok";
}
