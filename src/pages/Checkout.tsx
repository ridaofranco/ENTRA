import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useLocation, useNavigate, Navigate } from 'react-router-dom';
import { Button } from '@/src/components/ui/button';
import { Card } from '@/src/components/ui/card';
import { Input } from '@/src/components/ui/input';
import { ArrowLeft, CheckCircle2, ShieldCheck, Ticket as TicketIcon, Calendar, MapPin, Copy, Download, Tag, Percent, Trash, X, Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { collection, Timestamp, doc, getDoc, updateDoc, query, where, getDocs } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '@/src/lib/firebase';
import { cn, formatCurrency } from '@/src/lib/utils';
import { comisionGlobal, comisionDeEvento, calcularTotales, COMISION_POR_DEFECTO } from '@/src/lib/comision';
import { useAuth } from '@/src/context/AuthContext';
import { useLang, textos, dateLocale } from '@/src/lib/i18n';
import { leerOrigen } from '@/src/lib/attribution';
import { leerRrpp } from '@/src/lib/rrpp';

interface SelectedTicket {
  type: string;
  price: number;
  quantity: number;
}

interface SuccessState {
  orderId: string;
  tickets: Array<{
    id: string;
    qrCode: string;
    type: string;
  }>;
}

// QR image URL from a value (uses api.qrserver.com — no dependency needed)
function qrImageUrl(value: string, size = 220): string {
  return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&margin=8&data=${encodeURIComponent(value)}`;
}

export default function Checkout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const lang = useLang();
  const t = textos(lang);

  const { event, selectedTickets } = location.state || {};

  const [step, setStep] = useState(1);
  const [isProcessing, setIsProcessing] = useState(false);
  const [buyerInfo, setBuyerInfo] = useState({
    name: user?.displayName || '',
    email: user?.email || '',
    dni: '',
    phone: '',
  });
  const [profileLoaded, setProfileLoaded] = useState(false);
  // Preguntas extra que cargó el productor al crear el evento (talle, empresa,
  // etc.). Hasta el 29/10 se guardaban en el evento pero el comprador nunca las
  // veía. El servidor (api/create-payment.ts) las vuelve a validar.
  const camposExtra: Array<{ id: string; label: string; type: string; required: boolean; placeholder?: string; options?: string[] }> =
    (Array.isArray((event as any)?.customFields) ? (event as any).customFields : [])
      .filter((c: any) => c?.id && String(c.label || '').trim());
  const [respuestasExtra, setRespuestasExtra] = useState<Record<string, string>>({});
  const faltaObligatoria = camposExtra.find((c) => c.required && !String(respuestasExtra[c.id] || '').trim());
  const [successState, setSuccessState] = useState<SuccessState | null>(null);

  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // --- Discount Code State ---
  const [discountCodeInput, setDiscountCodeInput] = useState('');
  const [appliedDiscount, setAppliedDiscount] = useState<{
    id: string;
    code: string;
    type: 'percentage' | 'fixed';
    value: number;
    amount: number;
  } | null>(null);
  const [discountError, setDiscountError] = useState<string | null>(null);
  const [isValidatingDiscount, setIsValidatingDiscount] = useState(false);
  // La comisión de la plataforma, leída de Firestore (se cachea 60s). Arranca en
  // el respaldo para que la pantalla no parpadee con un total distinto.
  const [comisionPlataforma, setComisionPlataforma] = useState<number>(COMISION_POR_DEFECTO);
  useEffect(() => {
    let vivo = true;
    comisionGlobal().then(v => { if (vivo) setComisionPlataforma(v); });
    return () => { vivo = false; };
  }, []);

  // Toast auto-hide
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  // =================== LOAD USER PROFILE DATA ===================
  useEffect(() => {
    const loadProfile = async () => {
      if (!user) return;
      try {
        const userDoc = await getDoc(doc(db, 'users', user.uid));
        if (userDoc.exists()) {
          const data = userDoc.data();
          setBuyerInfo((prev) => ({
            ...prev,
            name: prev.name || data.displayName || '',
            email: prev.email || data.email || '',
            dni: data.dni || '',
            phone: data.phone || '',
          }));
        }
        setProfileLoaded(true);
      } catch (err) {
        console.error('Error loading profile:', err);
        setProfileLoaded(true);
      }
    };
    loadProfile();
  }, [user]);

  // ==================== RETORNO DESDE MERCADOPAGO ====================
  // Al volver del pago, MP redirige a /checkout?status=success|failure|pending&order=ID.
  // Acá NO hay location.state (es una navegación nueva), así que resolvemos la
  // pantalla de resultado ANTES del guard que exige event/selectedTickets.
  // Los tickets ya los emitió el webhook tras confirmar el pago: al comprador le
  // llegan por email y quedan en su perfil (no dependemos de tenerlos en memoria).
  const returnParams = new URLSearchParams(location.search);
  const paymentStatus = returnParams.get('status');
  const returnOrderId = returnParams.get('order');

  if (paymentStatus) {
    const orderShort = returnOrderId ? returnOrderId.substring(0, 8).toUpperCase() : null;
    const isSuccess = paymentStatus === 'success';
    const isPending = paymentStatus === 'pending';

    return (
      <div className="pt-32 pb-20 px-6 max-w-xl mx-auto">
        <Card className="glass p-10 rounded-[2.5rem] border-white/10 text-center space-y-6">
          <div className="flex justify-center">
            <div
              className={cn(
                'w-20 h-20 rounded-full flex items-center justify-center',
                isSuccess ? 'bg-emerald-500/15 text-emerald-400'
                  : isPending ? 'bg-amber-500/15 text-amber-400'
                  : 'bg-red-500/15 text-red-400'
              )}
            >
              {isSuccess ? <CheckCircle2 className="w-10 h-10" />
                : isPending ? <Loader2 className="w-10 h-10 animate-spin" />
                : <X className="w-10 h-10" />}
            </div>
          </div>

          <div className="space-y-2">
            <h1 className="text-3xl font-heading font-black tracking-tighter uppercase">
              {isSuccess ? t.checkout.pagoConfirmado
                : isPending ? t.checkout.pagoEnProceso
                : t.checkout.pagoNoCompletado}
            </h1>
            <p className="text-muted-foreground text-sm leading-relaxed">
              {isSuccess
                ? t.checkout.retornoOk
                : isPending
                ? t.checkout.retornoPendiente
                : t.checkout.retornoFallo}
            </p>
            {orderShort && (
              <p className="text-xs text-muted-foreground pt-2">
                {t.checkout.ordenNro(orderShort)}
              </p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
            {isSuccess || isPending ? (
              <Button onClick={() => navigate('/perfil')} className="rounded-full font-bold">
                {t.checkout.verMisEntradas}
              </Button>
            ) : (
              <Button onClick={() => navigate('/eventos')} className="rounded-full font-bold">
                {t.checkout.volverEventos}
              </Button>
            )}
            <Button
              variant="ghost"
              onClick={() => navigate('/')}
              className="rounded-full hover:bg-primary/10 hover:text-primary"
            >
              {t.checkout.irInicio}
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  // Sin compra en curso (recargó la página, volvió atrás o entró por un link
  // viejo): antes quedaba la pantalla en negro. Lo mandamos a la cartelera.
  if (!event || !selectedTickets) {
    return <Navigate to="/eventos" replace />;
  }

  // Evento gratuito (reserva sin cobro). Se deriva TAMBIÉN del precio: un
  // evento con isFree apagado pero todas las entradas en $0 cobra $0 igual
  // (el server lo resuelve como gratis), así que se muestra como gratis.
  const isFreeEvent =
    Boolean((event as any)?.isFree) ||
    ((selectedTickets || []).length > 0 &&
      (selectedTickets || []).every((t: any) => !(Number(t.price) > 0)));

  // Calculate totals — para multi-día "por jornada", el precio se multiplica por
  // la cantidad de días que eligió el comprador (ticket.days).
  const subtotalOriginal = isFreeEvent ? 0 : (selectedTickets || []).reduce(
    (acc: number, ticket: any) => acc + (Number(ticket.price) || 0) * (Number(ticket.quantity) || 0) * (Number(ticket.days) || 1),
    0
  );

  // Un mail sin arroba no es un mail, y la entrada viaja por ahí: si no se valida,
  // se cobra una compra que después no se puede entregar (pasó el 15/9). El
  // `type="email"` del input no alcanza: sin <form>, el navegador nunca valida.
  const emailValido = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((v || '').trim());
  const emailMalEscrito = buyerInfo.email.trim().length > 0 && !emailValido(buyerInfo.email);

  const discountAmount = appliedDiscount?.amount || 0;
  const subtotal = Math.max(0, subtotalOriginal - discountAmount);

  // Modelo de comisiones ENTRÁ:
  // comisión + IVA sobre el precio del ticket, cobrada al comprador, más el
  // costo del procesador de pagos (4,99%), que también absorbe el comprador.
  // El organizador recibe el 100% de su ticket (subtotal).
  //
  // El porcentaje NO está escrito acá: es el del panel, y si el evento tiene el
  // suyo propio (un admin le puede poner 0%), manda ese. Es el mismo número que
  // aplica `api/create-payment.ts` al cobrar: lo que se muestra es lo que se cobra.
  const comisionPct = comisionDeEvento(event, comisionPlataforma);
  const { feeConIva: feeEntraConIva, total, processorFee } = calcularTotales(subtotal, comisionPct);
  const platformFee = subtotal > 0 ? (total - subtotal) : 0; // Lo que el comprador paga por encima del ticket

  const handleApplyDiscount = async () => {
    if (!discountCodeInput.trim()) return;
    
    setIsValidatingDiscount(true);
    setDiscountError(null);

    try {
      const code = discountCodeInput.trim().toUpperCase();
      const q = query(
        collection(db, 'discount_codes'),
        where('eventId', '==', event.id),
        where('code', '==', code),
        where('active', '==', true)
      );

      const querySnapshot = await getDocs(q);
      
      if (querySnapshot.empty) {
        setDiscountError(t.checkout.codigoInvalido);
        return;
      }

      const discountDoc = querySnapshot.docs[0];
      const discountData = discountDoc.data();

      // Validar expiración
      if (discountData.validUntil && discountData.validUntil.toDate() < new Date()) {
        setDiscountError(t.checkout.codigoExpirado);
        return;
      }

      // Validar usos
      if (discountData.maxUses && discountData.usedCount >= discountData.maxUses) {
        setDiscountError(t.checkout.codigoLimite);
        return;
      }

      // Calcular monto de descuento
      let amount = 0;
      if (discountData.type === 'percentage') {
        amount = Math.round(subtotalOriginal * (discountData.value / 100));
      } else {
        amount = discountData.value;
      }

      // No permitir que el descuento supere el subtotal
      amount = Math.min(amount, subtotalOriginal);

      setAppliedDiscount({
        id: discountDoc.id,
        code: discountData.code,
        type: discountData.type,
        value: discountData.value,
        amount
      });
      setDiscountCodeInput('');
      setToast({ message: t.checkout.codigoAplicado, type: 'success' });
    } catch (error) {
      console.error('Error validating discount:', error);
      setDiscountError(t.checkout.codigoError);
    } finally {
      setIsValidatingDiscount(false);
    }
  };

  const handleRemoveDiscount = () => {
    setAppliedDiscount(null);
    setDiscountError(null);
  };

  const handleConfirmPurchase = async () => {
    if (!buyerInfo.name || !buyerInfo.email || !buyerInfo.dni) {
      setToast({ message: t.checkout.completaCampos, type: 'error' });
      return;
    }
    if (!emailValido(buyerInfo.email)) {
      setToast({ message: t.checkout.emailInvalido, type: 'error' });
      setStep(1);
      return;
    }
    if (faltaObligatoria) {
      setToast({ message: t.checkout.faltaResponder(faltaObligatoria.label.trim()), type: 'error' });
      setStep(1);
      return;
    }

    setIsProcessing(true);
    try {
      // Para invitados, el buyerId debe ser exactamente 'guest' para cumplir
      // con las reglas de seguridad de Firestore (isValidOrder / isValidTicket).
      const buyerId = user?.uid || 'guest';

      // ================== TODO PASA POR EL BACKEND DE CONFIANZA ==================
      // /api/create-payment revalida precio y stock en el servidor y crea la ÚNICA
      // orden de la compra. Después:
      // - Evento PAGO: devuelve el link de MercadoPago; los tickets los emite el
      //   webhook (/api/mp-webhook) cuando el pago se confirma.
      // - Evento GRATIS (o total $0 por descuento): el server emite los tickets en
      //   la misma llamada, descuenta stock y manda el mail. Acá solo mostramos el
      //   resultado. Antes el navegador creaba una SEGUNDA orden y emitía tickets
      //   por su cuenta: ese era el bug de la doble orden.
      const payResp = await fetch('/api/create-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId: event.id,
          items: selectedTickets,
          // Jornadas elegidas en el evento ("un QR por día"). El servidor las
          // valida contra los días reales, cobra por cada una y emite un QR por
          // día. Antes no viajaban: se mostraba el precio por N días y se cobraba uno.
          selectedDayKeys: Array.isArray(event?.selectedDayKeys) ? event.selectedDayKeys : [],
          buyer: {
            name: buyerInfo.name,
            email: buyerInfo.email,
            dni: buyerInfo.dni,
            phone: buyerInfo.phone || '',
            // Sin código postal: se sacó el campo, y mandar el de CABA por
            // defecto sería inventarle el domicilio al que compra desde otro lado.
            // Un dato inventado es peor que ninguno para el motor de riesgo de MP.
          },
          buyerId,
          discountCode: appliedDiscount?.code || null,
          customAnswers: respuestasExtra,
          // De qué link vino esta persona (ver src/lib/attribution.ts). Va acá y
          // no en un servicio aparte a propósito: la atribución tiene que quedar
          // pegada a la orden, en la misma escritura, o se pierde justo en las
          // compras que importan.
          origen: leerOrigen(),
          // Código del relacionista si la persona entró por su link (?rp=). No
          // cambia el precio: el servidor solo lo anota en la orden y en las entradas.
          rrpp: leerRrpp(event.id),
        }),
      });
      const payData = await payResp.json().catch(() => null);
      if (!payResp.ok || !payData) {
        setToast({
          message: payData?.error || t.checkout.compraError,
          type: 'error',
        });
        return;
      }

      if (payData.init_point) {
        // Redirigir a MercadoPago (link de sandbox o real según MP_SANDBOX
        // en el servidor). Al volver caemos en /checkout?status=... (ver abajo).
        window.location.href = payData.init_point;
        return;
      }

      if (payData.free && payData.orderId) {
        // Reserva gratis confirmada por el server: tickets ya emitidos y mail enviado.
        // Guardamos dni/phone en el perfil para la próxima compra (best-effort).
        if (user?.uid && (buyerInfo.dni || buyerInfo.phone)) {
          try {
            const updateData: any = { updatedAt: Timestamp.now() };
            if (buyerInfo.dni) updateData.dni = buyerInfo.dni;
            if (buyerInfo.phone) updateData.phone = buyerInfo.phone;
            if (buyerInfo.name) updateData.displayName = buyerInfo.name;
            await updateDoc(doc(db, 'users', user.uid), updateData);
          } catch (profileError) {
            console.error('Error updating profile with buyer data:', profileError);
          }
        }

        setSuccessState({
          orderId: payData.orderId,
          tickets: Array.isArray(payData.tickets) ? payData.tickets : [],
        });
        setStep(3);
        return;
      }

      // Respuesta que no es ni link de pago ni reserva gratis: algo salió mal.
      setToast({ message: t.checkout.compraError, type: 'error' });
    } catch (error) {
      console.error('[Checkout] Error procesando la compra:', error);
      try {
        handleFirestoreError(error, OperationType.CREATE, 'orders/tickets');
      } catch (_) {
        // handleFirestoreError re-lanza para loguear; lo absorbemos para poder
        // mostrarle el toast al usuario en vez de cortar la ejecución.
      }
      setToast({ message: t.checkout.compraError2, type: 'error' });
    } finally {
      setIsProcessing(false);
    }
  };

  const formatEventDate = (date: any) => {
    if (date?.toDate) {
      return date.toDate().toLocaleDateString(dateLocale(lang), {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    }
    return '';
  };

  // Generate downloadable HTML tickets (opens new tab + auto-print)
  // Much nicer than a plain PNG: styled cards with header, QR, buyer info, footer
  const handleDownloadTickets = () => {
    if (!successState) return;

    const eventDateStr = formatEventDate(event.date);
    const orderShort = successState.orderId.substring(0, 8).toUpperCase();

    const html = `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="UTF-8">
<title>${lang === 'es' ? 'Entradas ENTRA' : 'ENTRA Tickets'} - ${event.title}</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
    background: #f5f5f5;
    padding: 20px;
    color: #1a1a1a;
  }
  .ticket {
    background: white;
    border-radius: 20px;
    margin: 24px auto;
    max-width: 640px;
    overflow: hidden;
    box-shadow: 0 10px 40px rgba(0, 0, 0, 0.12);
    page-break-inside: avoid;
  }
  .ticket-header {
    background: linear-gradient(135deg, #FF5C00 0%, #FF8C00 100%);
    color: white;
    padding: 28px 32px;
    position: relative;
  }
  .ticket-header .brand {
    font-size: 11px;
    letter-spacing: 4px;
    text-transform: uppercase;
    opacity: 0.85;
    font-weight: 700;
  }
  .ticket-header h1 {
    font-size: 28px;
    font-weight: 900;
    margin-top: 8px;
    line-height: 1.1;
    letter-spacing: -0.5px;
  }
  .ticket-header .ticket-type {
    display: inline-block;
    margin-top: 12px;
    padding: 6px 14px;
    background: rgba(255, 255, 255, 0.22);
    backdrop-filter: blur(10px);
    border-radius: 100px;
    font-size: 11px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 2px;
  }
  .ticket-body {
    padding: 32px;
    display: flex;
    gap: 32px;
    align-items: center;
  }
  .qr-section {
    text-align: center;
    flex-shrink: 0;
  }
  .qr-section .qr-wrap {
    background: white;
    border: 3px solid #FF5C00;
    border-radius: 16px;
    padding: 10px;
    display: inline-block;
  }
  .qr-section img {
    width: 160px;
    height: 160px;
    display: block;
  }
  .qr-section .code {
    font-family: 'Courier New', monospace;
    font-size: 10px;
    margin-top: 10px;
    color: #666;
    background: #f0f0f0;
    padding: 6px 10px;
    border-radius: 6px;
    word-break: break-all;
    max-width: 180px;
  }
  .info-section { flex-grow: 1; min-width: 0; }
  .info-row { margin-bottom: 14px; }
  .info-row:last-child { margin-bottom: 0; }
  .info-label {
    font-size: 9px;
    text-transform: uppercase;
    letter-spacing: 2px;
    color: #999;
    font-weight: 700;
    margin-bottom: 4px;
  }
  .info-value {
    font-size: 15px;
    font-weight: 700;
    color: #1a1a1a;
  }
  .info-value.small { font-size: 13px; }
  .ticket-footer {
    border-top: 2px dashed #e5e5e5;
    padding: 18px 32px;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .status {
    color: #22c55e;
    font-weight: 800;
    font-size: 12px;
    text-transform: uppercase;
    letter-spacing: 2px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .status::before {
    content: '';
    display: inline-block;
    width: 8px;
    height: 8px;
    background: #22c55e;
    border-radius: 50%;
  }
  .brand-footer {
    color: #FF5C00;
    font-weight: 900;
    font-size: 14px;
    letter-spacing: 1px;
  }
  .order-badge {
    font-family: 'Courier New', monospace;
    font-size: 11px;
    color: #999;
    background: #f5f5f5;
    padding: 4px 10px;
    border-radius: 6px;
  }
  @media print {
    body { padding: 0; background: white; }
    .ticket {
      box-shadow: none;
      border: 1px solid #ddd;
      margin: 12px auto;
    }
  }
  @media (max-width: 600px) {
    .ticket-body { flex-direction: column; text-align: center; }
    .info-section { text-align: center; }
  }
</style>
</head>
<body>
${successState.tickets.map((ticket, i) => `
<div class="ticket">
  <div class="ticket-header">
    <div class="brand">ENTRA by DER</div>
    <h1>${event.title}</h1>
    <div class="ticket-type">${ticket.type}</div>
  </div>
  <div class="ticket-body">
    <div class="qr-section">
      <div class="qr-wrap">
        <img src="${qrImageUrl(ticket.qrCode, 320)}" alt="QR Code" />
      </div>
      <div class="code">${ticket.qrCode}</div>
    </div>
    <div class="info-section">
      <div class="info-row">
        <div class="info-label">${t.checkout.titular}</div>
        <div class="info-value">${buyerInfo.name}</div>
      </div>
      <div class="info-row">
        <div class="info-label">${t.checkout.dni}</div>
        <div class="info-value small">${buyerInfo.dni}</div>
      </div>
      <div class="info-row">
        <div class="info-label">${t.checkout.ticketFecha}</div>
        <div class="info-value small">${eventDateStr}</div>
      </div>
      <div class="info-row">
        <div class="info-label">${t.checkout.ticketLugar}</div>
        <div class="info-value small">${event.venue || ''}${event.location ? ', ' + event.location : ''}</div>
      </div>
    </div>
  </div>
  <div class="ticket-footer">
    <span class="status">${t.checkout.ticketValido}</span>
    <span class="order-badge">${t.checkout.ordenNro(orderShort)} · ${i + 1}/${successState.tickets.length}</span>
    <span class="brand-footer">ENTRA</span>
  </div>
</div>
`).join('')}
<script>
  // Auto-print after images load
  window.addEventListener('load', function() {
    setTimeout(function() { window.print(); }, 500);
  });
</script>
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank');
    // Revoke after a delay so the new tab has time to load
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  // Step 1: Buyer Information
  const step1Content = (
    <motion.div
      initial={{ opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 20 }}
      className="space-y-6"
    >
      <h2 className="text-2xl font-heading font-black tracking-tighter">{t.checkout.tusDatos}</h2>

      {/* Aca es donde mas gente abandona, asi que lo destacado tiene que ser el permiso
          para seguir sin cuenta (que es lo que el sistema hace de verdad: la compra va con
          buyerId 'guest' y Profile busca las entradas por buyerEmail, no por cuenta).
          El login queda como link chico para el que ya la tiene. */}
      {!user && (
        <div className="bg-primary/10 border border-primary/20 rounded-2xl p-4 space-y-2">
          <p className="text-sm text-primary font-bold">
            {t.checkout.invitadoTitulo}
          </p>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {t.checkout.invitadoTexto}
          </p>
          <Link to="/auth/login" className="inline-block text-xs text-muted-foreground underline hover:text-primary transition-colors">
            {t.checkout.yaTengoCuenta}
          </Link>
        </div>
      )}

      <div className="space-y-4">
        <div className="space-y-2">
          <label className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
            {t.checkout.nombreCompleto}
          </label>
          <Input
            value={buyerInfo.name}
            onChange={(e) => setBuyerInfo({ ...buyerInfo, name: e.target.value })}
            placeholder={t.checkout.nombrePlaceholder}
            className="bg-white/5 border-white/10 h-12 rounded-2xl"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              {t.checkout.email}
            </label>
            <Input
              type="email"
              value={buyerInfo.email}
              onChange={(e) => setBuyerInfo({ ...buyerInfo, email: e.target.value })}
              placeholder={t.checkout.emailPlaceholder}
              className={cn(
                "bg-white/5 border-white/10 h-12 rounded-2xl",
                emailMalEscrito && "border-red-500/60"
              )}
            />
            {emailMalEscrito && (
              <p className="text-[11px] text-red-400">{t.checkout.emailInvalido}</p>
            )}
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              {t.checkout.dni}
            </label>
            <Input
              value={buyerInfo.dni}
              onChange={(e) => setBuyerInfo({ ...buyerInfo, dni: e.target.value })}
              placeholder={t.checkout.dniPlaceholder}
              className="bg-white/5 border-white/10 h-12 rounded-2xl"
            />
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              {t.checkout.telefono}
            </label>
            <Input
              type="tel"
              value={buyerInfo.phone}
              onChange={(e) => setBuyerInfo({ ...buyerInfo, phone: e.target.value })}
              placeholder={t.checkout.telefonoPlaceholder}
              className="bg-white/5 border-white/10 h-12 rounded-2xl"
            />
          </div>

          {camposExtra.length > 0 && (
            <div className="space-y-4 pt-2">
              <p className="text-xs font-bold uppercase tracking-widest text-orange-500">
                {t.checkout.preguntasOrganizador}
              </p>
              {camposExtra.map((campo) => {
                const valor = respuestasExtra[campo.id] || '';
                const cambiar = (v: string) => setRespuestasExtra((prev) => ({ ...prev, [campo.id]: v.slice(0, 200) }));
                const clase = 'w-full bg-white/5 border border-white/10 rounded-2xl px-4 text-sm';
                const opciones = (campo.options || []).map((o) => String(o).trim()).filter(Boolean);
                return (
                  <div key={campo.id} className="space-y-2">
                    <label htmlFor={`extra-${campo.id}`} className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                      {campo.label.trim()}
                      {campo.required && <span className="normal-case font-normal"> ({t.checkout.obligatorio})</span>}
                    </label>
                    {campo.type === 'select' && opciones.length > 0 ? (
                      <select
                        id={`extra-${campo.id}`}
                        value={valor}
                        onChange={(e) => cambiar(e.target.value)}
                        className={cn(clase, 'h-12')}
                      >
                        <option value="">{t.checkout.elegiUnaOpcion}</option>
                        {opciones.map((o) => (
                          <option key={o} value={o}>{o}</option>
                        ))}
                      </select>
                    ) : campo.type === 'textarea' ? (
                      <textarea
                        id={`extra-${campo.id}`}
                        value={valor}
                        onChange={(e) => cambiar(e.target.value)}
                        placeholder={campo.placeholder || ''}
                        maxLength={200}
                        rows={3}
                        className={cn(clase, 'py-3')}
                      />
                    ) : (
                      <Input
                        id={`extra-${campo.id}`}
                        type={campo.type === 'number' ? 'number' : 'text'}
                        inputMode={campo.type === 'number' ? 'decimal' : undefined}
                        value={valor}
                        onChange={(e) => cambiar(e.target.value)}
                        placeholder={campo.placeholder || ''}
                        maxLength={200}
                        className="bg-white/5 border-white/10 h-12 rounded-2xl"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* El código postal se sacó del checkout el 20/9 a pedido de Franco: es un
              campo más en la pantalla donde se pierde gente, y el que compra una
              entrada no entiende para qué se lo piden.
              ⚠️ Venía del ticket WCS-43463 de MercadoPago: era la señal antifraude
              del domicilio, la única que faltaba. Sin ella, MP tiene menos contexto
              del comprador al evaluar el riesgo y puede rechazar más pagos. Se
              siguen mandando nombre, mail, DNI y teléfono. Si aparecen rechazos
              raros, esto es lo primero que hay que volver a mirar. */}
        </div>
      </div>

      <Button
        disabled={!buyerInfo.name || !emailValido(buyerInfo.email) || !buyerInfo.dni || Boolean(faltaObligatoria)}
        onClick={() => setStep(2)}
        className="w-full h-14 orange-gradient border-none font-heading font-black text-lg rounded-xl"
      >
        {t.checkout.siguiente}
      </Button>
    </motion.div>
  );

  // Step 2: Review and Confirm
  const step2Content = (
    <motion.div
      initial={{ opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 20 }}
      className="space-y-6"
    >
      <h2 className="text-2xl font-heading font-black tracking-tighter">{t.checkout.revisarCompra}</h2>

      <div className="space-y-4">
        <div className="bg-white/5 rounded-2xl p-4 border border-white/10">
          <h3 className="text-sm font-bold uppercase tracking-widest text-muted-foreground mb-4">
            {t.checkout.datosComprador}
          </h3>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t.checkout.nombreLabel}</span>
              <span className="font-bold">{buyerInfo.name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t.checkout.emailLabel}</span>
              <span className="font-bold">{buyerInfo.email}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t.checkout.dniLabel}</span>
              <span className="font-bold">{buyerInfo.dni}</span>
            </div>
          </div>
          <Button
            variant="ghost"
            onClick={() => setStep(1)}
            className="w-full mt-4 text-xs font-bold"
          >
            {t.checkout.editar}
          </Button>
        </div>

        <div className="bg-white/5 rounded-2xl p-4 border border-white/10">
          <h3 className="text-sm font-bold uppercase tracking-widest text-muted-foreground mb-4">
            {t.checkout.entradasTitulo}
          </h3>
          <div className="space-y-2">
            {selectedTickets.map((ticket: SelectedTicket, index: number) => (
              <div key={index} className="flex justify-between text-sm">
                <span className="text-muted-foreground">
                  {ticket.quantity}x {ticket.type}
                </span>
                <span className="font-bold">
                  {formatCurrency(Number(ticket.quantity || 0) * Number(ticket.price || 0))}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex gap-4">
        <Button
          variant="ghost"
          onClick={() => setStep(1)}
          className="h-12 px-6 font-bold"
        >
          {t.checkout.volver}
        </Button>
        <Button
          disabled={isProcessing}
          onClick={handleConfirmPurchase}
          className="flex-grow h-12 orange-gradient border-none font-heading font-black rounded-xl"
        >
          {isProcessing ? t.checkout.procesando : (isFreeEvent ? t.checkout.confirmarReserva : t.checkout.confirmarCompra)}
        </Button>
      </div>
    </motion.div>
  );

  // Step 3: Success — muestra el QR visual, no solo el texto del UUID
  const step3Content = successState && (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className="space-y-8"
    >
      {/* Header de éxito */}
      <div className="text-center space-y-4">
        <div className="w-20 h-20 bg-green-500/20 text-green-500 rounded-full flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-12 h-12" />
        </div>
        <div className="space-y-2">
          <h2 className="text-4xl font-heading font-black tracking-tighter">
            {isFreeEvent ? t.checkout.reservaConfirmada : t.checkout.compraExitosa}
          </h2>
          <p className="text-lg text-muted-foreground">
            {t.checkout.ordenNro(successState.orderId.substring(0, 8).toUpperCase())}
          </p>
          <p className="text-sm text-muted-foreground">
            {successState.tickets.length} {t.checkout.entradasGeneradas(successState.tickets.length)}
          </p>
        </div>
      </div>

      {/* Botón prominente de descarga de todas las entradas */}
      <Button
        onClick={handleDownloadTickets}
        className="w-full h-14 orange-gradient border-none font-heading font-black text-base rounded-xl flex items-center justify-center gap-3"
      >
        <Download className="w-5 h-5" />
        {t.checkout.descargarEntradas(successState.tickets.length)}
      </Button>

      {/* Tickets con QR visual grande */}
      <div className="space-y-6">
        {successState.tickets.map((ticket, index) => (
          <Card
            key={ticket.id}
            className="glass rounded-3xl border-white/10 overflow-hidden"
          >
            {/* Header del ticket */}
            <div className="orange-gradient p-5 flex items-center justify-between">
              <div className="text-white">
                <p className="text-[10px] font-bold uppercase tracking-widest opacity-80">
                  {t.checkout.entradaDe(index + 1, successState.tickets.length)}
                </p>
                <p className="text-lg font-heading font-black leading-tight">
                  {event.title}
                </p>
                <p className="text-xs font-bold uppercase tracking-wider opacity-90 mt-1">
                  {ticket.type}
                </p>
              </div>
              <TicketIcon className="w-10 h-10 text-white opacity-90" />
            </div>

            {/* Info + QR */}
            <div className="p-6 flex flex-col md:flex-row gap-6 items-center">
              <div className="flex-grow space-y-3 w-full md:w-auto">
                <div className="flex items-center gap-2 text-sm">
                  <Calendar className="w-4 h-4 text-primary flex-shrink-0" />
                  <span className="font-bold">{formatEventDate(event.date)}</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <MapPin className="w-4 h-4 text-primary flex-shrink-0" />
                  <span className="font-bold">
                    {event.venue}{event.location ? `, ${event.location}` : ''}
                  </span>
                </div>
                <div className="pt-3 border-t border-white/10">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                    {t.checkout.titular}
                  </p>
                  <p className="text-sm font-bold">{buyerInfo.name}</p>
                  <p className="text-xs text-muted-foreground">{t.checkout.dniPrefix(buyerInfo.dni)}</p>
                </div>
                <div className="flex gap-2 pt-2">
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(ticket.qrCode);
                    }}
                    className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground hover:text-primary transition-colors px-3 py-1.5 rounded-lg bg-white/5 border border-white/10"
                  >
                    <Copy className="w-3 h-3" />
                    {t.checkout.copiarCodigo}
                  </button>
                  <button
                    onClick={handleDownloadTickets}
                    className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground hover:text-primary transition-colors px-3 py-1.5 rounded-lg bg-white/5 border border-white/10"
                  >
                    <Download className="w-3 h-3" />
                    {t.checkout.descargarPDF}
                  </button>
                </div>
              </div>

              {/* QR Code visual */}
              <div className="flex-shrink-0">
                <div className="bg-white p-3 rounded-2xl">
                  <img
                    src={qrImageUrl(ticket.qrCode, 220)}
                    alt={`QR ticket ${ticket.type}`}
                    width={220}
                    height={220}
                    className="block"
                  />
                </div>
                <p className="text-[9px] font-mono text-center text-muted-foreground mt-2 break-all max-w-[220px]">
                  {ticket.qrCode}
                </p>
              </div>
            </div>
          </Card>
        ))}
      </div>

      <div className="bg-primary/10 border border-primary/20 rounded-2xl p-4">
        <p className="text-sm text-primary font-bold mb-2">
          {t.checkout.listoTitulo}
        </p>
        <p className="text-xs text-primary/80">
          {t.checkout.listoBajada(buyerInfo.email)}
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <Link to="/perfil" className="flex-grow">
          <Button className="w-full orange-gradient border-none font-heading font-black h-12 rounded-xl">
            {t.checkout.verMisEntradasBtn}
          </Button>
        </Link>
        <Link to="/eventos" className="flex-grow">
          <Button
            variant="outline"
            className="w-full h-12 rounded-xl border-white/10 font-heading font-black"
          >
            {t.checkout.seguirExplorando}
          </Button>
        </Link>
      </div>
    </motion.div>
  );

  return (
    <div className="pt-32 pb-20 px-6 max-w-5xl mx-auto">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
        {/* Main Content */}
        <div className="lg:col-span-2 space-y-8">
          {/* Header */}
          <div className="flex items-center gap-4">
            <Link to="/eventos">
              <Button
                variant="ghost"
                size="icon"
                className="rounded-full hover:bg-primary/10 hover:text-primary h-12 w-12"
              >
                <ArrowLeft className="w-5 h-5" />
              </Button>
            </Link>
            <h1 className="text-3xl font-heading font-black tracking-tighter uppercase">
              {step === 3 ? t.checkout.compraCompletada : t.checkout.finalizarCompra}
            </h1>
          </div>

          {/* Progress Indicators */}
          {step !== 3 && (
            <div className="flex items-center gap-3">
              {[1, 2].map((i) => (
                <div key={i} className="flex items-center gap-3">
                  <motion.div
                    animate={{
                      backgroundColor: step >= i ? 'rgb(249, 115, 22)' : 'rgba(255, 255, 255, 0.05)',
                      borderColor:
                        step >= i ? 'rgb(249, 115, 22)' : 'rgba(255, 255, 255, 0.1)',
                    }}
                    className={cn(
                      'w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm border transition-colors'
                    )}
                  >
                    {step > i ? (
                      <CheckCircle2 className="w-5 h-5" />
                    ) : (
                      <span>{i}</span>
                    )}
                  </motion.div>
                  {i < 2 && (
                    <motion.div
                      animate={{
                        backgroundColor:
                          step > i ? 'rgb(249, 115, 22)' : 'rgba(255, 255, 255, 0.05)',
                      }}
                      className="w-12 h-1 rounded-full"
                    />
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Content */}
          <div className="mt-8">
            {step === 1 && step1Content}
            {step === 2 && step2Content}
            {step === 3 && step3Content}
          </div>
        </div>

        {/* Summary Sidebar */}
        {step !== 3 && (
          <div className="lg:sticky lg:top-28 lg:h-fit">
            <Card className="glass p-6 rounded-[2.5rem] border-white/10 space-y-6">
              <div className="space-y-3">
                {/* Si el evento no tiene foto, ANTES quedaba un <img> sin src: una
                    caja gris vacía justo arriba del precio, que es el peor lugar
                    para que algo se vea roto. Ahora cae a una portada de marca. */}
                <div className="relative w-full h-24 rounded-2xl overflow-hidden">
                  {event.image ? (
                    <img
                      src={event.image}
                      alt={event.title}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#FF5C00]/30 via-[#18181B] to-black">
                      <span className="font-heading font-black text-lg tracking-tight text-white/90">
                        ENTRÁ
                      </span>
                    </div>
                  )}
                </div>
                <h3 className="text-sm font-heading font-bold line-clamp-2">
                  {event.title}
                </h3>
                <div className="space-y-1 text-xs text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 flex-shrink-0" />
                    <span>{formatEventDate(event.date)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 flex-shrink-0" />
                    <span>{event.venue}</span>
                  </div>
                </div>
              </div>

              <div className="border-t border-white/5" />

               {/* Tickets Summary */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                  {t.checkout.entradasTitulo}
                </h4>
                <div className="space-y-3">
                  {selectedTickets.map((ticket: SelectedTicket, i: number) => {
                    // Mostramos el PRECIO BASE de la entrada (igual que en el resto
                    // del checkout y en el Subtotal). Los cargos (servicio + procesador)
                    // se desglosan UNA sola vez más abajo y cierran en el Total. Antes
                    // acá se mostraba el "precio final con cargos" por entrada, que
                    // confundía: la misma entrada aparecía con dos precios distintos.
                    const basePrice = Number(ticket.price) || 0;
                    return (
                      <div key={i} className="flex justify-between items-start text-sm border-b border-white/5 pb-2.5 last:border-none last:pb-0">
                        <div>
                          <span className="font-bold text-white">
                            {ticket.quantity}x {ticket.type}
                          </span>
                          {ticket.quantity > 1 && (
                            <span className="block text-[10px] text-muted-foreground/80 font-sans">
                              {formatCurrency(basePrice)} {t.checkout.cadaUno}
                            </span>
                          )}
                        </div>
                        <span className="font-bold text-white font-sans">
                          {formatCurrency(basePrice * ticket.quantity)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-white/5" />

              {/* Pricing */}
              <div className="space-y-4">
                {/* Discount Code Input */}
                {!appliedDiscount ? (
                  <div className="space-y-2">
                    <div className="flex gap-2">
                      <div className="relative flex-grow">
                        <Tag className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                        <Input
                          value={discountCodeInput}
                          onChange={(e) => setDiscountCodeInput(e.target.value.toUpperCase())}
                          placeholder={t.checkout.codigoPlaceholder}
                          className="pl-9 bg-white/5 border-white/10 h-10 rounded-xl text-xs font-bold"
                          onKeyDown={(e) => e.key === 'Enter' && handleApplyDiscount()}
                        />
                      </div>
                      <Button 
                        onClick={handleApplyDiscount}
                        disabled={!discountCodeInput.trim() || isValidatingDiscount}
                        className="h-10 px-4 orange-gradient border-none font-heading font-black text-xs rounded-xl"
                      >
                        {isValidatingDiscount ? <Loader2 className="w-4 h-4 animate-spin" /> : t.checkout.aplicar}
                      </Button>
                    </div>
                    {discountError && (
                      <p className="text-[10px] font-bold text-red-500 ml-1 uppercase tracking-wider">
                        {discountError}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="bg-green-500/10 border border-green-500/20 rounded-2xl p-3 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-green-500/20 flex items-center justify-center text-green-500">
                        <Percent className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-widest text-green-500">
                          {t.checkout.descuentoAplicado}
                        </p>
                        <p className="text-sm font-black text-white">
                          {appliedDiscount.code}
                        </p>
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={handleRemoveDiscount}
                      className="h-8 w-8 rounded-full hover:bg-red-500/20 hover:text-red-500"
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                )}

                <div className="space-y-3 pt-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">{t.comun.subtotal}</span>
                    <div className="text-right">
                      {appliedDiscount && (
                        <p className="text-xs text-muted-foreground line-through opacity-50">
                          {formatCurrency(subtotalOriginal)}
                        </p>
                      )}
                      <p className="font-bold">{formatCurrency(subtotal)}</p>
                    </div>
                  </div>

                  {appliedDiscount && (
                    <div className="flex justify-between text-sm text-green-500">
                      <span className="flex items-center gap-1">
                        <Tag className="w-3 h-3" />
                        {t.checkout.descuentoLinea(
                          appliedDiscount.type === 'percentage'
                            ? `${appliedDiscount.value}%`
                            : t.checkout.descuentoFijo
                        )}
                      </span>
                      <span className="font-bold">-{formatCurrency(discountAmount)}</span>
                    </div>
                  )}

                  {subtotal > 0 ? (
                    <>
                      {/* UNA sola línea de cargo, y sin porcentajes ni IVA a la vista.
                          Antes eran dos líneas ("Cargo por Servicio ENTRÁ (8% + IVA)" y
                          "Costo de Procesamiento (4.99%)"): tres números y dos
                          porcentajes justo en el momento de pagar, que es donde la
                          gente abandona. La cuenta NO cambia, es exactamente la misma
                          plata: cambia cómo se presenta. La aclaración de qué incluye
                          va abajo, chica, para el que quiera mirarla. */}
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">Cargo por servicio</span>
                        <span className="font-bold">
                          {formatCurrency(feeEntraConIva + processorFee)}
                        </span>
                      </div>
                      <p className="text-[11px] leading-snug text-muted-foreground/70">
                        Incluye el servicio de ENTRÁ y el procesamiento del pago.
                      </p>
                    </>
                  ) : (
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Comisión ENTRÁ</span>
                      <span className="font-bold text-green-500 uppercase tracking-widest text-xs">Gratis</span>
                    </div>
                  )}

                  <div className="border-t border-white/5 pt-3 flex justify-between items-end">
                    <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                      Total
                    </span>
                    <span className="text-3xl font-heading font-black orange-text-gradient">
                      {formatCurrency(total)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Security Note */}
              <div className="bg-primary/5 rounded-2xl p-4 border border-primary/10 flex gap-3">
                <ShieldCheck className="w-5 h-5 text-primary flex-shrink-0 mt-0.5" />
                <p className="text-[11px] text-muted-foreground leading-relaxed uppercase tracking-wider font-bold">
                  Tu compra está protegida por ENTRA. Tus datos personales no son compartidos.
                </p>
              </div>
            </Card>
          </div>
        )}
      </div>

      {/* Toast Notification */}
      {toast && (
        <motion.div
          initial={{ opacity: 0, y: 50 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 50 }}
          className={`fixed bottom-4 left-4 right-4 sm:left-auto sm:bottom-8 sm:right-8 sm:max-w-md px-6 py-4 rounded-2xl shadow-2xl z-50 flex items-center gap-3 ${
            toast.type === 'success' ? 'bg-green-600' : 'bg-red-600'
          } text-white font-bold`}
        >
          {toast.message}
        </motion.div>
      )}
    </div>
  );
}
