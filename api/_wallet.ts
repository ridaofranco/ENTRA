// LA ENTRADA EN LA BILLETERA DEL CELULAR (Google Wallet y Apple Wallet). Pedido de
// Franco, 28/11/2026: «esto de apple y google podría ir a ENTRA también, sería lo
// ideal… arrancá con entra». Es el mismo sistema que ya anda en PASE (repo pase,
// api/_wallet*.ts), adaptado a Firestore.
//
// ── CÓMO FUNCIONA ──────────────────────────────────────────────────────────────
// El mail de la entrada y «Mis entradas» muestran dos botones oficiales: «Agregar a
// Google Wallet» y «Agregar a Apple Wallet». NO llevan la entrada adentro: apuntan a
//   https://www.entratickets.com/api/wallet/google?t=<qrCode>
//   https://www.entratickets.com/api/wallet/apple?t=<qrCode>
// y la entrada se arma recién cuando la persona toca el botón. Así:
//   · el envío del mail no depende de Google ni de Apple (si se caen, el QR sale igual);
//   · la entrada sale con los datos del momento (si el evento cambió de hora, el que
//     la agrega después ya la ve bien);
//   · el QR de la billetera es EXACTAMENTE `tickets.qrCode`, el mismo texto que busca
//     la puerta (src/pages/AccessControl.tsx: where('qrCode', '==', código)). Nada
//     nuevo que validar.
//
// ── TRANSFERENCIAS ─────────────────────────────────────────────────────────────
// Al reclamar una entrada transferida (src/pages/ClaimTicket.tsx) el ticket cambia de
// dueño y de qrCode, pero conserva su id. Por eso el número de serie del pase NO es el
// id solo: es `<id del ticket>-<huella del qrCode>`. Si Apple pide la versión nueva de
// un pase cuyo QR ya no es el vigente, se le devuelve ANULADO y sin QR: el celular del
// dueño anterior nunca recibe el QR del nuevo.
//
// ── INTERRUPTORES (apagados por defecto) ──────────────────────────────────────
// Publicar esto no cambia nada hasta que se prenda en Vercel:
//   ENTRA_WALLET_GOOGLE=1  + GOOGLE_WALLET_ISSUER_ID + GOOGLE_WALLET_CREDENCIALES
//   ENTRA_WALLET_APPLE=1   + APPLE_WALLET_PASS_TYPE_ID + APPLE_WALLET_TEAM_ID
//                          + APPLE_WALLET_CERT_P12 (+ APPLE_WALLET_CERT_CLAVE)
//                          + APPLE_WALLET_SECRETO
// Si falta CUALQUIERA de las variables, el botón no aparece aunque el interruptor
// esté en 1: nunca se muestra un botón que no anda.
//
// ⚠️ Vercel no admite más de 12 funciones y ENTRÁ ya tiene las 12: esto entra por
// api/lead.ts con la ruta /api/wallet/* de vercel.json (igual que PASE con album.ts).
//
// Sin precios: la entrada en la billetera nunca muestra montos.

import { createHash } from "node:crypto";

export type IdiomaWallet = "es" | "en" | "pt" | "fr" | "it";
export const IDIOMAS_WALLET: IdiomaWallet[] = ["es", "en", "pt", "fr", "it"];

export function idiomaWallet(x: unknown): IdiomaWallet {
  const l = String(x ?? "").toLowerCase().slice(0, 2);
  return (IDIOMAS_WALLET as string[]).includes(l) ? (l as IdiomaWallet) : "es";
}

/** Etiqueta de idioma para Google (LocalizedString) y para el formato de fechas. */
export const LOCALE: Record<IdiomaWallet, string> = { es: "es-419", en: "en-US", pt: "pt-BR", fr: "fr-FR", it: "it-IT" };

export const TEXTOS: Record<IdiomaWallet, {
  evento: string; fecha: string; lugar: string; nombre: string; entrada: string;
  verEntradas: string; personal: string; ayuda: string; organiza: string; anulado: string;
  /** Línea chica debajo de los botones, en el mail. */
  bajada: string;
  apple: string; google: string;
  errorTitulo: string; errorTexto: string;
}> = {
  es: {
    evento: "Evento", fecha: "Fecha", lugar: "Lugar", nombre: "Nombre", entrada: "Entrada",
    verEntradas: "Ver mis entradas", personal: "Entrada personal: se valida en la puerta con este QR. No la compartas.",
    ayuda: "¿Dudas? Escribinos por WhatsApp", organiza: "Organiza",
    anulado: "Esta entrada ya no es válida.",
    bajada: "Guardala en el celular y tenela a mano en la puerta, aunque no tengas señal.",
    apple: "Agregar a Apple Wallet", google: "Agregar a la Billetera de Google",
    errorTitulo: "No pudimos armar tu entrada", errorTexto: "Probá de nuevo en un rato. Mientras tanto, tu QR sigue en el mail y en «Mis entradas».",
  },
  en: {
    evento: "Event", fecha: "Date", lugar: "Venue", nombre: "Name", entrada: "Ticket",
    verEntradas: "View my tickets", personal: "Personal ticket: scanned at the door with this QR code. Don't share it.",
    ayuda: "Questions? Message us on WhatsApp", organiza: "Organizer",
    anulado: "This ticket is no longer valid.",
    bajada: "Save it on your phone and have it ready at the door, even with no signal.",
    apple: "Add to Apple Wallet", google: "Add to Google Wallet",
    errorTitulo: "We couldn't build your ticket", errorTexto: "Please try again in a while. Your QR code is still in the email and in «My tickets».",
  },
  pt: {
    evento: "Evento", fecha: "Data", lugar: "Local", nombre: "Nome", entrada: "Ingresso",
    verEntradas: "Ver meus ingressos", personal: "Ingresso pessoal: validado na entrada com este QR. Não compartilhe.",
    ayuda: "Dúvidas? Fale com a gente no WhatsApp", organiza: "Organização",
    anulado: "Este ingresso não é mais válido.",
    bajada: "Salve no celular e tenha em mãos na entrada, mesmo sem sinal.",
    apple: "Adicionar à Carteira da Apple", google: "Adicionar à Carteira do Google",
    errorTitulo: "Não conseguimos gerar o ingresso", errorTexto: "Tente de novo daqui a pouco. Seu QR continua no e-mail e em «Meus ingressos».",
  },
  fr: {
    evento: "Événement", fecha: "Date", lugar: "Lieu", nombre: "Nom", entrada: "Billet",
    verEntradas: "Voir mes billets", personal: "Billet personnel : contrôlé à l'entrée avec ce QR code. Ne le partagez pas.",
    ayuda: "Des questions ? Écrivez-nous sur WhatsApp", organiza: "Organisateur",
    anulado: "Ce billet n'est plus valable.",
    bajada: "Enregistrez-le sur votre téléphone et gardez-le à portée de main à l'entrée, même sans réseau.",
    apple: "Ajouter à Apple Wallet", google: "Ajouter à Google Wallet",
    errorTitulo: "Impossible de créer votre billet", errorTexto: "Réessayez dans un moment. Votre QR code reste dans l'e-mail et dans «Mes billets».",
  },
  it: {
    evento: "Evento", fecha: "Data", lugar: "Luogo", nombre: "Nome", entrada: "Biglietto",
    verEntradas: "Vedi i miei biglietti", personal: "Biglietto personale: si convalida all'ingresso con questo QR. Non condividerlo.",
    ayuda: "Domande? Scrivici su WhatsApp", organiza: "Organizza",
    anulado: "Questo biglietto non è più valido.",
    bajada: "Salvalo sul telefono e tienilo a portata di mano all'ingresso, anche senza rete.",
    apple: "Aggiungi a Apple Wallet", google: "Aggiungi a Google Wallet",
    errorTitulo: "Non siamo riusciti a creare il biglietto", errorTexto: "Riprova tra poco. Il tuo QR è sempre nell'e-mail e in «I miei biglietti».",
  },
};

// ── INTERRUPTORES ──────────────────────────────────────────────────────────────

const env = (k: string) => (process.env[k] ?? "").trim();

export function googleWalletPrendido(): boolean {
  return env("ENTRA_WALLET_GOOGLE") === "1" && !!env("GOOGLE_WALLET_ISSUER_ID") && !!env("GOOGLE_WALLET_CREDENCIALES");
}

export function appleWalletPrendido(): boolean {
  return env("ENTRA_WALLET_APPLE") === "1" && !!env("APPLE_WALLET_PASS_TYPE_ID") && !!env("APPLE_WALLET_TEAM_ID")
    && !!env("APPLE_WALLET_CERT_P12") && env("APPLE_WALLET_SECRETO").length >= 16;
}

// ── COLORES (los de la marca ENTRÁ) ────────────────────────────────────────────

export const NARANJA_ENTRA = "#FF5C00";
export const FONDO_ENTRA = "#0C0C0E";

export const rgbCss = (hex: string) =>
  `rgb(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)})`;

// ── DATOS DE LA ENTRADA ────────────────────────────────────────────────────────

export type DatosEntrada = {
  /** `tickets.qrCode`: lo que lleva el QR y lo que valida la puerta. "" si ya no es el vigente. */
  token: string;
  /** El id del documento en `tickets`. */
  ticketId: string;
  /** Número de serie del pase: `<ticketId>-<huella del qrCode>` (ver TRANSFERENCIAS). */
  serie: string;
  eventoId: string;
  evento: string;
  /** ISO 8601, o null si el evento no tiene fecha confirmada. */
  inicio: string | null;
  /** La fecha está confirmada pero la hora no (isTimeTBD). */
  sinHora: boolean;
  lugar: string;
  direccion: string;
  nombre: string;
  /** Tipo de entrada (General, VIP…) y, en eventos por jornada, el día. */
  categoria: string;
  /** Foto del evento por URL https, para la cabecera de Google. */
  imagenUrl: string | null;
  organizador: string;
  anulado: boolean;
  idioma: IdiomaWallet;
  /** «Mis entradas» en entratickets.com. */
  linkEntradas: string;
};

export const BASE_PUBLICA = "https://www.entratickets.com";

/** Huella corta del qrCode (no lo revela: va en el número de serie, que es visible). */
export const huellaQr = (qr: string) => createHash("sha256").update(`entra-wallet:${qr}`).digest("hex").slice(0, 16);

const TOKEN_OK = /^[A-Za-z0-9_-]{16,128}$/;
export const tokenValido = (t: unknown): t is string => typeof t === "string" && TOKEN_OK.test(t.trim());

/** Ids de Firestore (20 letras) y la huella: lo que acepta un número de serie. */
const SERIE_OK = /^([A-Za-z0-9]{10,40})-([0-9a-f]{16})$/;
export function partirSerie(serie: unknown): { ticketId: string; huella: string } | null {
  const m = String(serie ?? "").match(SERIE_OK);
  return m ? { ticketId: m[1], huella: m[2] } : null;
}

const fmtClaveAR = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit", day: "2-digit" });
const aFecha = (v: any): Date | null => {
  let d: Date | null = null;
  if (v instanceof Date) d = v;
  else if (v && typeof v.toDate === "function") d = v.toDate();
  else if (v && typeof v.seconds === "number") d = new Date(v.seconds * 1000);
  else if (v && typeof v._seconds === "number") d = new Date(v._seconds * 1000);
  else if (typeof v === "string" && v) d = new Date(v);
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

function diaCorto(clave: string, idioma: IdiomaWallet): string {
  try {
    const [y, m, d] = clave.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString(LOCALE[idioma], { day: "numeric", month: "short", timeZone: "UTC" });
  } catch { return clave; }
}

/**
 * Junta lo que va en la entrada a partir del qrCode (el botón) o del número de serie
 * (lo que manda Apple cuando pide la versión nueva). `db` es el Firestore del Admin SDK.
 * Devuelve null si el ticket o el evento no existen.
 */
export async function leerDatosEntrada(db: any, por: { token?: string; serie?: string }, lang?: unknown): Promise<DatosEntrada | null> {
  let snap: any = null;
  let huellaPedida: string | null = null;
  if (por.serie) {
    const p = partirSerie(por.serie);
    if (!p) return null;
    huellaPedida = p.huella;
    const s = await db.collection("tickets").doc(p.ticketId).get();
    snap = s.exists ? s : null;
  } else if (por.token) {
    const q = await db.collection("tickets").where("qrCode", "==", String(por.token).trim()).limit(1).get();
    snap = q.empty ? null : q.docs[0];
  }
  if (!snap) return null;
  const tk = snap.data() || {};
  const qr = String(tk.qrCode ?? "");
  if (!qr) return null;

  const evSnap = await db.collection("events").doc(String(tk.eventId ?? "")).get();
  if (!evSnap.exists) return null;
  const ev = evSnap.data() || {};
  const idioma = idiomaWallet(lang);

  // El QR que pidió Apple ya no es el del ticket (lo reclamó otra persona): anulado y sin QR.
  const qrVigente = huellaPedida === null || huellaPedida === huellaQr(qr);
  const serie = `${snap.id}-${huellaPedida ?? huellaQr(qr)}`;

  // Fecha: la de la jornada si la entrada es de un día puntual; si no, la del evento.
  const diasValidos: string[] = Array.isArray(tk.validDays) ? tk.validDays.filter((x: unknown) => typeof x === "string") : [];
  let inicio: Date | null = ev.isDateTBD ? null : aFecha(ev.date);
  if (inicio && diasValidos.length && Array.isArray(ev.days)) {
    const jornada = ev.days.map((d: any) => aFecha(d?.date)).find((d: Date | null) => d && fmtClaveAR.format(d) === diasValidos[0]);
    if (jornada) inicio = jornada;
  }
  const tipo = String(tk.ticketType || "General");
  const categoria = diasValidos.length === 1 ? `${tipo} · ${diaCorto(diasValidos[0], idioma)}` : tipo;

  const anulado = !qrVigente || tk.status === "cancelled" || tk.status === "refunded" || ev.status === "cancelled";
  const imagen = typeof ev.image === "string" && /^https:\/\//.test(ev.image) ? ev.image : null;

  return {
    token: qrVigente ? qr : "",
    ticketId: snap.id,
    serie,
    eventoId: evSnap.id,
    evento: String(ev.title || tk.eventTitle || "Evento").slice(0, 120),
    inicio: inicio ? inicio.toISOString() : null,
    sinHora: !!ev.isTimeTBD,
    lugar: ev.isVenueTBD ? "" : String(ev.venue ?? "").slice(0, 120),
    direccion: ev.isVenueTBD ? "" : String(ev.location ?? "").slice(0, 160),
    // Una entrada transferida conserva el nombre del comprador original
    // (ClaimTicket no lo cambia): ahí no se muestra un nombre que no es el del dueño.
    nombre: tk.transferredAt ? "" : String(tk.buyerName ?? "").slice(0, 120),
    categoria: categoria.slice(0, 60),
    imagenUrl: imagen,
    organizador: String(ev.organizerName ?? "").slice(0, 80),
    anulado,
    idioma,
    linkEntradas: `${BASE_PUBLICA}/perfil`,
  };
}

/** Fecha legible en el idioma de la entrada y en hora de Buenos Aires (la de los eventos). */
export function fechaLegible(iso: string | null, idioma: IdiomaWallet, sinHora = false): string {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat(LOCALE[idioma], {
      weekday: "short", day: "numeric", month: "short", year: "numeric",
      ...(sinHora ? {} : { hour: "2-digit", minute: "2-digit" }),
      timeZone: "America/Argentina/Buenos_Aires",
    }).format(new Date(iso));
  } catch { return iso; }
}

/** ISO con el desfase de Buenos Aires (-03:00), que es como lo piden Google y Apple. */
export function isoBuenosAires(iso: string): string {
  const d = new Date(new Date(iso).getTime() - 3 * 3600_000);
  return d.toISOString().replace(/\.\d{3}Z$/, "-03:00");
}

// ── BOTONES ────────────────────────────────────────────────────────────────────

export function enlacesWallet(token: string, idioma: IdiomaWallet) {
  const t = encodeURIComponent(token);
  return {
    google: googleWalletPrendido() ? `${BASE_PUBLICA}/api/wallet/google?t=${t}&lang=${idioma}` : null,
    apple: appleWalletPrendido() ? `${BASE_PUBLICA}/api/wallet/apple?t=${t}&lang=${idioma}` : null,
  };
}

/**
 * Los botones para el MAIL, uno por entrada. Devuelve "" si los dos están apagados:
 * con los interruptores en 0 el mail sale idéntico, byte por byte, al de siempre.
 *
 * Las imágenes van por URL (www.entratickets.com/wallet/...) y no incrustadas: son los
 * botones oficiales, livianos, y si una casilla bloquea imágenes queda el texto
 * alternativo, que igual es un link que anda. Google pide alto mínimo de 48 px y no
 * tocar el botón; Apple, usar su distintivo oficial (public/wallet/apple/<idioma>.png).
 */
export function botonesWalletMail(token: string, idioma: IdiomaWallet): string {
  if (!token) return "";
  const e = enlacesWallet(token, idioma);
  if (!e.google && !e.apple) return "";
  const tx = TEXTOS[idioma];
  const celdas: string[] = [];
  if (e.apple) {
    celdas.push(`<a href="${e.apple}" style="display:inline-block;margin:6px;text-decoration:none;">` +
      `<img src="${BASE_PUBLICA}/wallet/apple/${idioma}.png" alt="${tx.apple}" height="48" style="display:block;height:48px;width:auto;border:0;" /></a>`);
  }
  if (e.google) {
    celdas.push(`<a href="${e.google}" style="display:inline-block;margin:6px;text-decoration:none;">` +
      `<img src="${BASE_PUBLICA}/wallet/google/${idioma}@2x.png" alt="${tx.google}" height="48" style="display:block;height:48px;width:auto;border:0;" /></a>`);
  }
  return `<div style="text-align:center;margin:-4px 0 18px 0;">${celdas.join("")}` +
    `<p style="margin:4px 0 0 0;font-size:12px;line-height:1.5;color:#71717A;">${tx.bajada}</p></div>`;
}
