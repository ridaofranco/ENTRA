# Arma las imágenes fijas de la entrada en la billetera del celular (Google Wallet y
# Apple Wallet). Se corre a mano UNA vez (o cuando cambie el logo de ENTRÁ):
#
#   python3 scripts/wallet-imagenes.py
#
# Qué saca:
#  - public/wallet/entra-icono-660.png  el ícono cuadrado de ENTRÁ (el de la app,
#    public/pwa-512.png), que Google usa como logo de la entrada (lo recorta en círculo).
#  - api/_wallet-imagenes.ts  el ícono (29, 58 y 87 px) y el logo de ENTRÁ en blanco
#    (para fondo oscuro) y en negro (para fondo claro), en base64, porque Apple los
#    exige ADENTRO del archivo .pkpass.
#
# Los botones oficiales «Agregar a Google Wallet» (public/wallet/google/) vienen tal
# cual del paquete de Google, copiados de PASE: no se redibujan.
import base64
import io
from pathlib import Path

from PIL import Image

RAIZ = Path(__file__).resolve().parent.parent


def png(img: Image.Image) -> bytes:
    b = io.BytesIO()
    img.save(b, "PNG", optimize=True)
    return b.getvalue()


icono = Image.open(RAIZ / "public/pwa-512.png").convert("RGBA")
icono.resize((660, 660), Image.LANCZOS).save(RAIZ / "public/wallet/entra-icono-660.png", optimize=True)
iconos = {n: png(icono.resize((px, px), Image.LANCZOS)) for n, px in
          (("icon.png", 29), ("icon@2x.png", 58), ("icon@3x.png", 87))}

# Logo blanco con la Á naranja (public/entra-logo.png). Apple lo muestra arriba a la
# izquierda, hasta 160x50 puntos: se recorta al dibujo y se deja un margen chico.
blanco = Image.open(RAIZ / "public/entra-logo.png").convert("RGBA")
blanco = blanco.crop(blanco.getbbox())

# El mismo logo con las letras en casi negro (la Á sigue naranja), para entradas de
# color claro donde el blanco no se lee.
negro = blanco.copy()
px = negro.load()
for y in range(negro.height):
    for x in range(negro.width):
        r, g, b, a = px[x, y]
        if a and r > 200 and g > 200 and b > 200:
            px[x, y] = (17, 17, 17, a)


def logo(img: Image.Image, alto: int) -> bytes:
    pad = round(alto * 0.12)
    h = alto - pad * 2
    w = round(img.width * h / img.height)
    lienzo = Image.new("RGBA", (w + 2, alto), (0, 0, 0, 0))
    lienzo.paste(img.resize((w, h), Image.LANCZOS), (0, pad))
    return png(lienzo)


def bloque(nombre: str, archivos: dict) -> str:
    filas = "\n".join(f'  "{k}": "{base64.b64encode(v).decode()}",' for k, v in archivos.items())
    return f"export const {nombre} = {{\n{filas}\n}};\n"


logos_b = {"logo.png": logo(blanco, 50), "logo@2x.png": logo(blanco, 100), "logo@3x.png": logo(blanco, 150)}
logos_n = {"logo.png": logo(negro, 50), "logo@2x.png": logo(negro, 100), "logo@3x.png": logo(negro, 150)}

(RAIZ / "api/_wallet-imagenes.ts").write_text(
    "// GENERADO por scripts/wallet-imagenes.py: no editar a mano.\n"
    "// Imágenes fijas que Apple exige adentro del .pkpass (ícono obligatorio y logo).\n"
    + bloque("ICONO_PNG", iconos)
    + bloque("LOGO_ENTRA_BLANCO_PNG", logos_b)
    + bloque("LOGO_ENTRA_OSCURO_PNG", logos_n),
    encoding="utf-8",
)
print("listo: public/wallet/entra-icono-660.png y api/_wallet-imagenes.ts")
