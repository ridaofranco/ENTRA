# Manual de la revista de ENTRÁ

Lo usa el turno noche para escribir notas del blog de ENTRÁ (www.entratickets.com/blog). Arrancó el 29/10/2026 con 12 notas publicadas y 2 nuevas en borrador (las de esta carpeta). Modelo: el manual de la revista de LABURO. Esto es solo de ENTRÁ.

## Para qué es
Que quien organiza un evento chico o mediano en Argentina (fiesta, recital, obra, taller, evento gratuito con cupo) encuentre respuestas concretas cuando busca cómo vender entradas, y que quien compra resuelva sus dudas (no me llegó, me olvidé el celular, se canceló). Que Google y las IA citen a ENTRÁ en esas respuestas.

## Públicos
1. **Organizadores** (productores independientes, bandas, teatros chicos, talleristas, clubes): cómo poner precio, cómo vender, cómo controlar la puerta, papeles.
2. **Compradores**: dudas antes y después de comprar, seguridad, qué hacer si algo falla.

## Pilares (rotar)
- Vender: precio, tandas, cortesías, promoción, medir.
- Puerta: control de acceso, QR, truchas, cupo.
- Papeles y normas: facturación, capacidad, permisos. **Solo con fuente oficial abierta.**
- Comprador: problemas y seguridad.

## Tono
Voseo rioplatense. Concreto, en pasos, con listas. Sin marketing ni superlativos. Se escribe como alguien que hizo eventos y sabe dónde se rompen.

## Reglas duras
- **Nunca guion largo (raya larga) ni semiguion (raya media).** Comas, dos puntos o paréntesis.
- Sin clientes, sin testimonios, sin casos ni cifras inventadas.
- Del producto se afirma solo lo de `src/pages/Productores.tsx`, `src/pages/Ayuda.tsx` y `public/llms.txt` (cobrás el 100% del precio, el comprador paga servicio y procesamiento con desglose, panel con cupos, descuentos, cortesías y venta en tiempo real, exportación de compradores, QR único que vale una vez, transferencia oficial, soporte por WhatsApp, revisión del evento antes de publicar). Cualquier otra función: verificarla en `src/` o `api/` antes de nombrarla, y no afirmar detalles (por ejemplo qué columnas trae la exportación) sin verlos en el código.
- Todo dato del mundo (leyes, montos, topes, plazos) con fuente oficial abierta y lista «Fuentes» al pie. Sin fuente, afuera. Lo impositivo termina en «confirmalo con tu contador»: no damos asesoramiento.
- **ENTRÁ no es acreditación.** Congresos, corporativos, invitados con credencial: eso es PASE (pase.somosder.ar). Staff: LABURO.
- 900 a 1.300 palabras, 3 o 4 FAQ (respuestas de 2 a 4 oraciones que se entiendan solas).

## Estructura HTML de cada nota
Copiar una nota existente de `public/blog/` (por ejemplo `no-me-llego-la-entrada-al-mail.html`). Orden fijo:
- `<head>`: charset, viewport, theme-color `#0a0a0a`, color-scheme dark, `<title>` (Title Case, termina en `| ENTRÁ`), description (140 a 170 caracteres), canonical `https://www.entratickets.com/blog/<slug>`, iconos, `<link rel="stylesheet" href="/blog.css">`, og:* (type article, site_name ENTRÁ, image `/og-image.png`), twitter:card.
- Dos `application/ld+json`: `Article` (headline, description, inLanguage es-AR, datePublished y dateModified, author Organization SOMOS DER, publisher Organization ENTRÁ, mainEntityOfPage, image) y `FAQPage` con las mismas preguntas que el cuerpo.
- `<body>`: `header.nav > .wrap.nav-in` (wordmark `ENTR<b>Á</b>` + `a.btn.btn-ghost` Blog), `.wrap > article` con `p.kicker` («Guía» o «Guía para productores»), `h1`, `p.meta` («Por SOMOS DER · fecha · N min de lectura»), la línea fija `p.origen` (ver abajo), `p.lead`, secciones `h2`, `ul`, `<b>`, `h2 Preguntas frecuentes` con `<details>` (el primero `open`) y `<summary>`, `div.cta` (h2, p, `a.btn.btn-primary`), `div.more` (kicker «Seguir leyendo» + 2 enlaces con «→»), y si hay datos externos un segundo `div.more` con kicker «Fuentes» y `<ul>` de enlaces. Footer igual al de las demás.
- Línea fija debajo de `p.meta`, igual en todas las notas en español (16/11/2026). Es el enlace de cada nota a la portada y a `/vender-entradas` con el texto con el que nos buscan; se copia tal cual:
  `<p class="origen">Del blog de ENTRÁ, la <a href="/">ticketera</a> de SOMOS DER para <a href="/vender-entradas">vender entradas online</a>.</p>`
  Solo va en español: las traducciones (en, pt, fr, it) NO la llevan, porque esas dos páginas están en español.
- Enlaces: 1 o 2 a `/vender-entradas/<slug>` (fiestas, recitales-y-shows, festivales, teatro, talleres-y-charlas, eventos-gratuitos-con-reserva) y 2 a notas existentes.

## Checklist de publicación
1. Archivo en `public/blog/<slug>.html` (slug = nombre del archivo).
2. Validar: JSON-LD parsea con `python3 -c json.loads`, 0 guiones largos, enlaces internos existen en `public/`.
3. Entrada en `api/sitemap.ts` (`['/blog/<slug>', 'monthly', '0.6']`).
4. Tarjeta `a.hcard` en `public/blog/index.html` (kicker, h2, resumen, meta con fecha y minutos).
5. Línea en la sección «Blog» de `public/llms.txt`.
6. Build, deploy, verificar 200 en producción y que aparezca en `/sitemap.xml`.
7. Mandar la URL a IndexNow.
8. Traducciones (en, pt, fr, it): ver `editorial/BLOG-5-IDIOMAS.md`. Se dejan en `editorial/traducciones/<slug>.<idioma>.html` y se suben con `npm run blog:i18n:subir` (hreflang, índices, sitemap y llms.txt salen solos).

## Publicadas (no repetir)
Cómo elegir ticketera y comisiones · comprar sin estafas · control de acceso el día del evento · datos de ventas que tiene que dar una ticketera · entradas truchas y duplicadas · evento cancelado o reprogramado · me olvidé el celular · no me llegó la entrada al mail · checklist del primer evento · para qué sirve el QR · precio y tandas · promocionar y medir ventas.
16/11: entrada VIP o general, tipos de entrada (5 idiomas). Ojo: un tipo con «preventa», «anticipada», «early», «promo» o «lote» en el nombre se oculta al lanzar la venta oficial (EventDetail.tsx).
25/11: comprar entradas para un grupo de amigos (5 idiomas). Ojo: la página del evento deja sumar hasta 4 entradas por tipo por compra (EventDetail.tsx, Math.min(available, 4)); todas las entradas de una orden van a nombre de quien compra hasta que se transfieren. Para la OG y capturas, Playwright no tiene navegador en el servidor: usar executablePath '/usr/bin/google-chrome'.
27/11: pago rechazado o pendiente al comprar una entrada (5 idiomas). Ojo: la entrada se emite solo con pago aprobado y recién ahí se descuenta el stock (mp-webhook.ts); el mail de rechazo sale solo con rechazo definitivo, una vez por orden, con pasos según status_detail (_payment-failed.ts); _cron-reconciliar.ts rescata pagos aprobados sin aviso. Playwright para la OG: require('/opt/der-node/node_modules/playwright') + executablePath de Chrome.
30/11: cambiar la fecha o el lugar de un evento con entradas vendidas (5 idiomas). Ojo: guardar fecha, hora o lugar en el panel (EventDashboard.tsx) NO avisa a los compradores (solo «Cancelado» manda mail, notify-event-cancelled.ts); Mis Tickets y el PDF de Profile.tsx leen la fecha del evento, así que muestran la nueva; el QR no cambia y el escáner no valida fecha en eventos de un día; el recordatorio de la víspera no se repite si ya salió (reminderSentAt); en varios días cada entrada guarda validDays de la orden, así que mover los días con ventas puede dar rechazo en la puerta. OG de una sola nota: copia de og.cjs con el bucle limitado a un archivo.
02/12: me rechazaron la entrada en la puerta, qué significa cada aviso (5 idiomas). Ojo: los avisos salen de processTicket en AccessControl.tsx (no encontrado, otro evento, cancelado/devuelto, en transferencia, no válido hoy, ya ingresó hoy, ya utilizado con «Ingresó hace X», error al procesar); el buscador por persona busca por nombre, mail o DNI; el reclamo de una transferencia genera QR nuevo (ClaimTicket.tsx). Mis Tickets muestra el estado de la orden, no si la entrada ya se usó: no prometerlo. Las notas se armaron con un generador de una sola plantilla por idioma (datos + gen.py) y el CDN cachea el 404 si se pide la URL antes del deploy (se limpia solo).
04/12: pausar o cerrar la venta de entradas (5 idiomas). Ojo: el estado se cambia en la edición del evento del panel (EventDashboard.tsx: Pendiente, Activo, Pausado, Cancelado); con «Pausado» la página muestra «Venta pausada» y no deja comprar, y create-payment.ts rechaza el pago (409) aunque la página estuviera abierta; pausar NO avisa a los compradores; el escáner y el recordatorio de la víspera siguen andando (_cron-recordatorio.ts cuenta paused). Para cerrar un solo tipo: bajar su «Capacidad total» a lo vendido (queda en 0, se muestra agotado). Generador en el scratchpad de la sesión (gen.py + contenido.py), plantilla = nota del 30/11 en cada idioma.
07/12: fiesta de cumpleaños con entrada, cómo cobrarla (5 idiomas). Ojo: las cortesías (handleGenerateCourtesy en EventDashboard.tsx) NO descuentan el cupo de venta: `available` solo baja con compras (_emitir-entradas.ts); si se dan varias, bajar la capacidad a mano. «Evento oculto» (CreateEvent.tsx): no aparece en la cartelera, solo con link directo. Generador en el scratchpad (gen.py + contenido.py + contenido_trad.py), plantilla = nota del 04/12; los índices por idioma que regenera blog-i18n quedan sin pie de familia: correr pie-familia.py DESPUÉS de `blog:i18n:subir`.
09/12: un comprador pide la devolución, cómo reembolsar una entrada (5 idiomas, guía para productores). Ojo: «Devolver» (pestaña Asistentes, EventDashboard.tsx confirmRefundTicket) NO mueve plata: marca la entrada refunded, devuelve 1 al cupo de ese tipo y baja ticketsSold y recaudación; el escáner la rechaza con «Ticket cancelado / devuelto»; después ofrece abrir un mailto «Devolución en proceso» (trae plazos de 5 a 15 días hábiles, no repetirlos). La plata se devuelve desde la cuenta de Mercado Pago del organizador (fuente: MP Developers, reembolsos total/parcial, saldo suficiente, dos medios = dos reembolsos). «Devolver todos» pide escribir el nombre del evento. Generador en el scratchpad (gen.py + contenido.py, las 5 versiones en un solo archivo), plantilla = nota del 07/12.
11/12: compré como invitado, sin cuenta, dónde veo mi entrada (5 idiomas, guía para compradores). Ojo: Profile.tsx busca entradas y órdenes por buyerEmail, y la regla isEmailOwner de firestore.rules exige el mail VERIFICADO (desde el 4/12): con mail y clave hay que tocar el enlace de verificación antes de que aparezcan; con Google entran directo. create-payment.ts guarda el mail en minúsculas. «Transferir ticket» pide cuenta. Generador en el scratchpad (gen.py + contenido.py), plantilla = la nota «no me llegó la entrada» de cada idioma. Ojo: pie-familia.py cambia el espacio duro antes de «:» del pie en ~100 notas francesas; no commitear eso (git checkout de esas notas).
Borrador 29/10: facturar la venta de entradas si sos monotributista · cortesías e invitaciones.

## Próximos 15 temas (búsqueda que atacan)
1. **Cuántas entradas vender según la capacidad habilitada del lugar** («capacidad máxima salón CABA», «cuántas personas entran en un local»). Necesita norma de CABA abierta (la web de la AGC dio 503 el 29/10: reintentar).
2. **Puedo devolver una entrada comprada online** («devolución entradas ley defensa del consumidor», «botón de arrepentimiento entradas»). Ley 24.240 art. 34 abierta; falta abrir CCyC art. 1116 y la Res. 424/2020 antes de afirmar si aplica a espectáculos con fecha.
3. **Cómo vender entradas por Mercado Pago para un evento** («vender entradas con mercado pago»). Solo lo que hace `api/create-payment.ts` y `mp-oauth-*`.
4. **Cómo transferir una entrada a otra persona sin riesgo** («transferir entrada a un amigo»). Verificar flujo en `send-transfer-email.ts` y ClaimTicket.
5. **Descuentos y códigos promocionales para un evento** («código de descuento entradas evento»).
6. **Vender entradas para una obra de teatro independiente** («cómo vender entradas teatro independiente»).
7. **Lista anticipada vs. puerta: conviene vender en la puerta** («vender entradas en la puerta»).
8. **Permiso para hacer una fiesta o evento en CABA** («permiso evento CABA»). Solo con fuente de buenosaires.gob.ar.
9. **Cómo armar un evento con cupo para un taller o clase** («inscripción taller con cupo»).
10. **Abono o entrada por día en un festival** («abono festival o entrada por día»).
11. **SADAIC y AADI-CAPIF: qué pagar si pasás música** («SADAIC fiesta privada», «AADI CAPIF evento»). Solo con fuentes oficiales de cada entidad.
12. **Cómo saber si una entrada es original antes de comprarla de reventa** («entrada original o falsa»).
13. **Qué hacer si se cae internet en la puerta** («control de acceso sin internet»). Verificar en el escáner qué pasa offline antes de escribir.
14. **Qué datos pedir a quien compra y por qué (DNI, mail)** («ticketera pide DNI»).
15. **Evento gratuito: cómo evitar que reserven y no vengan** («evento gratis no vienen los inscriptos»).

## Pie con la familia y liquidación (16/11)
- Después de crear una nota o una guía (en cualquier idioma) corré `python3 scripts/pie-familia.py`: pone en el pie el bloque
  `<!-- familia -->` con los enlaces a SOMOS DER, PASE, LABURO e HITO en el idioma de la página. No se escribe a mano.
  `--check` avisa si a alguna página le falta.
- Origen de las consultas (17/11): toda página pública carga una sola vez `<script defer src="/origen-casa.js"></script>` antes de
  `</head>` (guarda de dónde vino la visita y avisa cuando alguien toca WhatsApp o un mail; el visitante no ve nada). Las notas
  copiadas de una existente ya lo traen; igual, después de crear una nota o una guía corré `python3 scripts/origen-casa.py`
  (no duplica; `--check` avisa si a alguna página le falta).
- Cuándo cobra el organizador: el plazo depende del medio de cobro; en Argentina es Mercado Pago, la venta entra directo a la
  cuenta de Mercado Pago que el organizador conecta desde el panel y se libera en los plazos de Mercado Pago según esa cuenta.
  Nunca poner días ni porcentajes de Mercado Pago en una nota.
