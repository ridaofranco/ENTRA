// APPLE WALLET: la entrada de evento («eventTicket») en formato .pkpass. Copia de la
// de PASE (repo pase, api/_wallet-apple.ts), con los datos de ENTRÁ.
// Documentación: developer.apple.com/documentation/walletpasses
//
// Un .pkpass es un ZIP con:
//   pass.json       los datos (evento, fecha, lugar, nombre, tipo de entrada, QR)
//   icon*.png       el ícono (obligatorio) · logo*.png el logo de ENTRÁ
//   manifest.json   el SHA-1 de cada archivo
//   signature       firma PKCS #7 separada del manifest, con el certificado del
//                   «Pass Type ID» y el intermedio de Apple (WWDR G4)
//
// Credenciales (variables de entorno, nunca en el repo):
//   APPLE_WALLET_PASS_TYPE_ID   pass.ar.somosder.entra
//   APPLE_WALLET_TEAM_ID        el Team ID de la cuenta de Apple Developer
//   APPLE_WALLET_CERT_P12       el certificado del Pass Type ID con su clave, .p12 en base64
//   APPLE_WALLET_CERT_CLAVE     la contraseña del .p12 (puede ir vacía)
//   APPLE_WALLET_SECRETO        texto al azar de 32+ letras: de acá sale la clave de cada
//                               entrada para el servicio web (no se guarda en ningún lado)
import forge from "node-forge";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import http2 from "node:http2";
import { ICONO_PNG, LOGO_ENTRA_BLANCO_PNG } from "./_wallet-imagenes.js";
import { TEXTOS, rgbCss, isoBuenosAires, FONDO_ENTRA, NARANJA_ENTRA, type DatosEntrada } from "./_wallet.js";

/** Intermedio de Apple para pases (WWDR G4, vence 10/12/2030). Es público:
 *  apple.com/certificateauthority/AppleWWDRCAG4.cer. SHA-256 EA:47:57:88:…:E1:4C. */
const WWDR_G4 = `-----BEGIN CERTIFICATE-----
MIIEVTCCAz2gAwIBAgIUE9x3lVJx5T3GMujM/+Uh88zFztIwDQYJKoZIhvcNAQEL
BQAwYjELMAkGA1UEBhMCVVMxEzARBgNVBAoTCkFwcGxlIEluYy4xJjAkBgNVBAsT
HUFwcGxlIENlcnRpZmljYXRpb24gQXV0aG9yaXR5MRYwFAYDVQQDEw1BcHBsZSBS
b290IENBMB4XDTIwMTIxNjE5MzYwNFoXDTMwMTIxMDAwMDAwMFowdTFEMEIGA1UE
Aww7QXBwbGUgV29ybGR3aWRlIERldmVsb3BlciBSZWxhdGlvbnMgQ2VydGlmaWNh
dGlvbiBBdXRob3JpdHkxCzAJBgNVBAsMAkc0MRMwEQYDVQQKDApBcHBsZSBJbmMu
MQswCQYDVQQGEwJVUzCCASIwDQYJKoZIhvcNAQEBBQADggEPADCCAQoCggEBANAf
eKp6JzKwRl/nF3bYoJ0OKY6tPTKlxGs3yeRBkWq3eXFdDDQEYHX3rkOPR8SGHgjo
v9Y5Ui8eZ/xx8YJtPH4GUnadLLzVQ+mxtLxAOnhRXVGhJeG+bJGdayFZGEHVD41t
QSo5SiHgkJ9OE0/QjJoyuNdqkh4laqQyziIZhQVg3AJK8lrrd3kCfcCXVGySjnYB
5kaP5eYq+6KwrRitbTOFOCOL6oqW7Z+uZk+jDEAnbZXQYojZQykn/e2kv1MukBVl
PNkuYmQzHWxq3Y4hqqRfFcYw7V/mjDaSlLfcOQIA+2SM1AyB8j/VNJeHdSbCb64D
YyEMe9QbsWLFApy9/a8CAwEAAaOB7zCB7DASBgNVHRMBAf8ECDAGAQH/AgEAMB8G
A1UdIwQYMBaAFCvQaUeUdgn+9GuNLkCm90dNfwheMEQGCCsGAQUFBwEBBDgwNjA0
BggrBgEFBQcwAYYoaHR0cDovL29jc3AuYXBwbGUuY29tL29jc3AwMy1hcHBsZXJv
b3RjYTAuBgNVHR8EJzAlMCOgIaAfhh1odHRwOi8vY3JsLmFwcGxlLmNvbS9yb290
LmNybDAdBgNVHQ4EFgQUW9n6HeeaGgujmXYiUIY+kchbd6gwDgYDVR0PAQH/BAQD
AgEGMBAGCiqGSIb3Y2QGAgEEAgUAMA0GCSqGSIb3DQEBCwUAA4IBAQA/Vj2e5bbD
eeZFIGi9v3OLLBKeAuOugCKMBB7DUshwgKj7zqew1UJEggOCTwb8O0kU+9h0UoWv
p50h5wESA5/NQFjQAde/MoMrU1goPO6cn1R2PWQnxn6NHThNLa6B5rmluJyJlPef
x4elUWY0GzlxOSTjh2fvpbFoe4zuPfeutnvi0v/fYcZqdUmVIkSoBPyUuAsuORFJ
EtHlgepZAE9bPFo22noicwkJac3AfOriJP6YRLj477JxPxpd1F1+M02cHSS+APCQ
A1iZQT0xWmJArzmoUUOSqwSonMJNsUvSq3xKX+udO7xPiEAGE/+QF4oIRynoYpgp
pU8RBWk6z/Kf
-----END CERTIFICATE-----`;

export type Firmante = { certPem: string; clavePem: string; passTypeId: string; teamId: string; secreto: string };

/** Lee el certificado del .p12 de las variables de entorno. */
export function leerFirmante(): Firmante {
  const p12b64 = (process.env.APPLE_WALLET_CERT_P12 ?? "").trim();
  const { certPem, clavePem } = desdeP12(Buffer.from(p12b64, "base64"), process.env.APPLE_WALLET_CERT_CLAVE ?? "");
  return {
    certPem, clavePem,
    passTypeId: (process.env.APPLE_WALLET_PASS_TYPE_ID ?? "").trim(),
    teamId: (process.env.APPLE_WALLET_TEAM_ID ?? "").trim(),
    secreto: (process.env.APPLE_WALLET_SECRETO ?? "").trim(),
  };
}

export function desdeP12(p12: Buffer, clave: string): { certPem: string; clavePem: string } {
  const asn1 = forge.asn1.fromDer(forge.util.createBuffer(p12.toString("binary")));
  const pk = forge.pkcs12.pkcs12FromAsn1(asn1, clave);
  const certBag = pk.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag]?.[0];
  const keyBag = pk.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag]?.[0]
    ?? pk.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag]?.[0];
  if (!certBag?.cert || !keyBag?.key) throw new Error("apple_wallet_p12_sin_certificado_o_clave");
  return { certPem: forge.pki.certificateToPem(certBag.cert), clavePem: forge.pki.privateKeyToPem(keyBag.key) };
}

/** La clave de ESTE pase para el servicio web. Sale del secreto y del número de
 *  serie: no hace falta guardarla en la base y no sirve para ningún otro pase. */
export const claveDelPase = (serial: string, secreto: string) =>
  createHmac("sha256", secreto).update(`entra-wallet:${serial}`).digest("hex").slice(0, 40);

export function claveCorrecta(autorizacion: unknown, serial: string, secreto: string): boolean {
  const recibida = String(autorizacion ?? "").replace(/^ApplePass\s+/i, "");
  const esperada = claveDelPase(serial, secreto);
  const a = Buffer.from(recibida), b = Buffer.from(esperada);
  return a.length === b.length && timingSafeEqual(a, b);
}

// ── pass.json (función pura: se prueba sin cuenta) ──

const WHATSAPP = "https://wa.me/5491171540675";

export function armarPassJson(d: DatosEntrada, o: { passTypeId: string; teamId: string; secreto: string; webServiceURL?: string }) {
  const tx = TEXTOS[d.idioma];
  const inicio = d.inicio ? isoBuenosAires(d.inicio) : null;
  return {
    formatVersion: 1,
    passTypeIdentifier: o.passTypeId,
    // id del ticket + huella del qrCode (ver TRANSFERENCIAS en _wallet.ts).
    serialNumber: d.serie,
    teamIdentifier: o.teamId,
    organizationName: "ENTRÁ",
    description: `${d.evento} · ${tx.entrada}`,
    ...(o.webServiceURL ? { webServiceURL: o.webServiceURL, authenticationToken: claveDelPase(d.serie, o.secreto) } : {}),
    // Los colores de la marca: fondo casi negro, texto blanco, etiquetas naranjas.
    backgroundColor: rgbCss(FONDO_ENTRA),
    foregroundColor: rgbCss("#FFFFFF"),
    labelColor: rgbCss(NARANJA_ENTRA),
    sharingProhibited: true,
    ...(d.anulado ? { voided: true } : {}),
    // EL MISMO qrCode que valida la puerta. Sin QR si ya no es el vigente.
    ...(d.token ? {
      barcodes: [{ format: "PKBarcodeFormatQR", message: d.token, messageEncoding: "iso-8859-1" }],
    } : {}),
    ...(inicio && !d.anulado ? { relevantDates: [{ startDate: inicio }] } : {}),
    semantics: {
      eventName: d.evento,
      ...(d.lugar ? { venueName: d.lugar } : {}),
      ...(inicio ? { eventStartDate: inicio } : {}),
      ...(d.nombre ? { attendeeName: d.nombre } : {}),
      admissionLevel: d.categoria,
    },
    eventTicket: {
      ...(inicio ? {
        headerFields: [{
          key: "fecha", label: tx.fecha, value: inicio,
          dateStyle: "PKDateStyleMedium", timeStyle: d.sinHora ? "PKDateStyleNone" : "PKDateStyleShort",
          ignoresTimeZone: false,
        }],
      } : {}),
      primaryFields: [{ key: "evento", label: tx.evento, value: d.evento }],
      secondaryFields: [
        { key: "nombre", label: tx.nombre, value: d.nombre || "-" },
        { key: "entrada", label: tx.entrada, value: d.categoria, textAlignment: "PKTextAlignmentRight" },
      ],
      ...(d.lugar ? { auxiliaryFields: [{ key: "lugar", label: tx.lugar, value: d.lugar }] } : {}),
      backFields: [
        ...(d.anulado ? [{ key: "anulado", label: "ENTRÁ", value: tx.anulado }] : []),
        ...(d.direccion ? [{ key: "direccion", label: tx.lugar, value: [d.lugar, d.direccion].filter(Boolean).join("\n") }] : []),
        ...(d.organizador ? [{ key: "organiza", label: tx.organiza, value: d.organizador }] : []),
        { key: "personal", label: tx.entrada, value: tx.personal },
        { key: "ver", label: tx.verEntradas, value: d.linkEntradas, attributedValue: `<a href="${d.linkEntradas}">${tx.verEntradas}</a>` },
        { key: "ayuda", label: tx.ayuda, value: WHATSAPP, attributedValue: `<a href="${WHATSAPP}">WhatsApp</a>` },
      ],
    },
  };
}

// ── Firma y paquete ──

const sha1 = (b: Buffer) => createHash("sha1").update(b).digest("hex");

/** Firma PKCS #7 separada (detached) del manifest, como pide Apple. */
export function firmarManifest(manifest: Buffer, certPem: string, clavePem: string): Buffer {
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(manifest.toString("binary"));
  const cert = forge.pki.certificateFromPem(certPem);
  p7.addCertificate(cert);
  p7.addCertificate(forge.pki.certificateFromPem(WWDR_G4));
  p7.addSigner({
    key: forge.pki.privateKeyFromPem(clavePem) as any,
    certificate: cert,
    digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      { type: forge.pki.oids.signingTime, value: new Date() as any },
    ],
  });
  p7.sign({ detached: true });
  return Buffer.from(forge.asn1.toDer(p7.toAsn1()).getBytes(), "binary");
}

/** Arma el .pkpass completo, con el ícono y el logo blanco de ENTRÁ (el fondo es oscuro). */
export function armarPkpass(passJson: object, f: { certPem: string; clavePem: string }): Buffer {
  const archivos: Record<string, Buffer> = { "pass.json": Buffer.from(JSON.stringify(passJson), "utf8") };
  for (const [n, b] of Object.entries(ICONO_PNG)) archivos[n] = Buffer.from(b, "base64");
  for (const [n, b] of Object.entries(LOGO_ENTRA_BLANCO_PNG)) archivos[n] = Buffer.from(b, "base64");
  const manifest: Record<string, string> = {};
  for (const [n, b] of Object.entries(archivos)) manifest[n] = sha1(b);
  archivos["manifest.json"] = Buffer.from(JSON.stringify(manifest), "utf8");
  archivos["signature"] = firmarManifest(archivos["manifest.json"], f.certPem, f.clavePem);
  return zip(archivos);
}

// ── ZIP (sin compresión: son unos pocos KB y no hace falta una librería) ──

const TABLA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(b: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = TABLA_CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function zip(archivos: Record<string, Buffer>): Buffer {
  const locales: Buffer[] = [], centrales: Buffer[] = [];
  let offset = 0;
  for (const [nombre, datos] of Object.entries(archivos)) {
    const n = Buffer.from(nombre, "utf8"), crc = crc32(datos);
    const loc = Buffer.alloc(30);
    loc.writeUInt32LE(0x04034b50, 0); loc.writeUInt16LE(20, 4); loc.writeUInt16LE(0x0800, 6); loc.writeUInt16LE(0, 8);
    loc.writeUInt16LE(0, 10); loc.writeUInt16LE(0x21, 12);
    loc.writeUInt32LE(crc, 14); loc.writeUInt32LE(datos.length, 18); loc.writeUInt32LE(datos.length, 22);
    loc.writeUInt16LE(n.length, 26); loc.writeUInt16LE(0, 28);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8);
    cen.writeUInt16LE(0, 10); cen.writeUInt16LE(0, 12); cen.writeUInt16LE(0x21, 14);
    cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(datos.length, 20); cen.writeUInt32LE(datos.length, 24);
    cen.writeUInt16LE(n.length, 28); cen.writeUInt16LE(0, 30); cen.writeUInt16LE(0, 32); cen.writeUInt16LE(0, 34);
    cen.writeUInt16LE(0, 36); cen.writeUInt32LE(0, 38); cen.writeUInt32LE(offset, 42);
    locales.push(loc, n, datos); centrales.push(cen, n);
    offset += 30 + n.length + datos.length;
  }
  const central = Buffer.concat(centrales);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(0, 4); fin.writeUInt16LE(0, 6);
  fin.writeUInt16LE(Object.keys(archivos).length, 8); fin.writeUInt16LE(Object.keys(archivos).length, 10);
  fin.writeUInt32LE(central.length, 12); fin.writeUInt32LE(offset, 16); fin.writeUInt16LE(0, 20);
  return Buffer.concat([...locales, central, fin]);
}

// ── Aviso de cambio a los celulares (APNs) ──
// Apple: «The notification uses the same certificate and private key that the
// creator of the pass used to sign the original, the push token registered by the
// device, and an empty JSON dictionary for the payload». Solo anda en producción.

export async function avisarCambio(pushTokens: string[], f: Firmante): Promise<{ ok: number; invalidos: string[] }> {
  if (!pushTokens.length) return { ok: 0, invalidos: [] };
  const cliente = http2.connect("https://api.push.apple.com:443", { cert: f.certPem, key: f.clavePem });
  const invalidos: string[] = [];
  let ok = 0;
  try {
    await Promise.all(pushTokens.map((pt) => new Promise<void>((resolver) => {
      const r = cliente.request({ ":method": "POST", ":path": `/3/device/${pt}`, "apns-topic": f.passTypeId, "content-type": "application/json" });
      r.setTimeout(8000, () => { r.close(); resolver(); });
      r.on("response", (h) => {
        const s = Number(h[":status"]);
        if (s === 200) ok++;
        else if (s === 410 || s === 400) invalidos.push(pt);
      });
      r.on("error", () => resolver());
      r.on("close", () => resolver());
      r.end("{}");
    })));
  } finally { cliente.close(); }
  return { ok, invalidos };
}
