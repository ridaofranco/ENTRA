import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Button } from '@/src/components/ui/button';
import { Card } from '@/src/components/ui/card';
import { Badge } from '@/src/components/ui/badge';
import { Calendar, MapPin, Clock, Share2, Info, Ticket, ChevronRight, Minus, Plus, AlertTriangle, CalendarPlus, Check } from 'lucide-react';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '@/src/lib/firebase';
import { formatCurrency, isEventFinished } from '@/src/lib/utils';
import { comisionGlobal, comisionDeEvento, calcularTotales, COMISION_POR_DEFECTO } from '@/src/lib/comision';
import PosterFallback from '@/src/components/PosterFallback';
import { resolveEventId } from '@/src/lib/slug';
import { useLang, textos, dateLocale } from '@/src/lib/i18n';
import { quedanPocas } from '@/src/lib/stock';

interface TicketType {
  type: string;
  price: number;
  available: number;
  isEarlyBird?: boolean;
}

interface Event {
  id: string;
  title: string;
  description: string;
  date: any;
  location: string;
  venue: string;
  price: number;
  image: string;
  category: string;
  tickets: TicketType[];
  status?: string;
  officialSaleLaunched?: boolean;
  isDateTBD?: boolean;
  isTimeTBD?: boolean;
  isVenueTBD?: boolean;
}

export default function EventDetail() {
  const { id } = useParams();
  const lang = useLang();
  const t = textos(lang);
  const loc = dateLocale(lang);
  const [event, setEvent] = useState<Event | null>(null);
  const [loading, setLoading] = useState(true);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [selectedDays, setSelectedDays] = useState<number[]>([]); // índices de días elegidos (multi-día por jornada)
  const [linkCopied, setLinkCopied] = useState(false);
  // Comisión de la plataforma (Firestore, cacheada 60s). El respaldo evita que el
  // total salte apenas carga la página.
  const [comisionPlataforma, setComisionPlataforma] = useState<number>(COMISION_POR_DEFECTO);
  useEffect(() => {
    let vivo = true;
    comisionGlobal().then(v => { if (vivo) setComisionPlataforma(v); });
    return () => { vivo = false; };
  }, []);

  const docId = resolveEventId(id);

  useEffect(() => {
    if (!docId) return;
    setLoading(true);

    const unsub = onSnapshot(doc(db, 'events', docId), (docSnap) => {
      if (docSnap.exists()) {
        const data = { id: docSnap.id, ...docSnap.data() } as Event;
        setEvent(data);
        
        // Only set initial quantities once when first loaded
        setQuantities(prev => {
          if (Object.keys(prev).length > 0) return prev;
          const initial: Record<string, number> = {};
          data.tickets.forEach((t: TicketType) => {
            initial[t.type] = 0;
          });
          return initial;
        });
      }
      setLoading(false);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, `events/${docId}`);
      setLoading(false);
    });

    return () => unsub();
  }, [docId]);

  const updateQty = (type: string, delta: number) => {
    setQuantities(prev => ({
      ...prev,
      [type]: Math.max(0, (prev[type] || 0) + delta)
    }));
  };

  // Multi-día: si es "un QR por día", el comprador elige las jornadas y el
  // precio se multiplica por la cantidad de días elegidos. Si es "un QR para todo
  // el evento", es un abono: no elige días, paga una vez y su QR vale todos los
  // días (una vez por día). Es la misma regla que aplica el servidor al cobrar
  // (api/_dias.ts): lo que se muestra es lo que se cobra.
  const isMultiDay = Boolean((event as any)?.isMultiDay);
  const entryMode = (event as any)?.entryMode;
  // Gratis se deriva TAMBIÉN del precio: un evento con isFree apagado pero
  // todas las entradas en $0 cobra $0 igual (el server lo resuelve como
  // gratis), así que no tiene sentido mostrarle cargos ni "Total Final".
  const isFree =
    Boolean((event as any)?.isFree) ||
    (Boolean(event?.tickets?.length) && (event?.tickets || []).every(t => !(Number(t.price) > 0)));
  const eventDays: any[] = Array.isArray((event as any)?.days) ? (event as any).days : [];
  const isPerDay = isMultiDay && entryMode === 'per_day' && eventDays.length > 0;
  const dayCount = isPerDay ? Math.max(1, selectedDays.length) : 1;

  const ticketsSubtotal = event?.tickets.reduce((acc, t) => acc + (quantities[t.type] || 0) * t.price, 0) || 0;
  const total = ticketsSubtotal * dayCount;
  // Tipado explícito: el reduce devolvía `unknown` y obligaba a un Number() en
  // cada uso (y rompía el que faltara).
  const totalQty: number = Object.values(quantities).reduce<number>((acc, q) => acc + (Number(q) || 0), 0);

  const toggleDay = (i: number) =>
    setSelectedDays(prev => (prev.includes(i) ? prev.filter(x => x !== i) : [...prev, i].sort((a, b) => a - b)));
  const needsDays = isPerDay && selectedDays.length === 0;

  // Clave YYYY-MM-DD de cada día, en hora de Argentina (la misma que arma el
  // servidor para validar los días elegidos y la puerta para dejar entrar). Con
  // la hora del navegador, alguien comprando desde otro huso mandaba otro día.
  const dayKey = (d: any): string | null => {
    const dt = d?.date?.toDate ? d.date.toDate() : (d?.date?.seconds ? new Date(d.date.seconds * 1000) : null);
    if (!dt || Number.isNaN(dt.getTime())) return null;
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(dt);
  };
  const allDayKeys = eventDays.map(dayKey).filter(Boolean) as string[];
  const selectedDayKeys = selectedDays.map(i => dayKey(eventDays[i])).filter(Boolean) as string[];
  // Días que habilita la entrada: los elegidos (por día) o todos (abono).
  const validDays = isPerDay ? selectedDayKeys : (isMultiDay ? allDayKeys : []);

  // La misma cuenta que el checkout y que el servidor al cobrar: la comisión sale
  // del panel (o la propia del evento, si un admin le puso una), nunca de un
  // número escrito acá. Antes había un 8% fijo, y con otra comisión mentía.
  const subtotalVal = total;
  const comisionPct = comisionDeEvento(event, comisionPlataforma);
  const {
    feeConIva: feeEntraConIva,
    total: finalCalculatedTotal,
    processorFee,
  } = calcularTotales(subtotalVal, comisionPct);

  // Check if event is available for purchase
  const isEventActive = !event?.status || event.status === 'active';

  // Check if sold out (all tickets have 0 available)
  const isSoldOut = event?.tickets?.length
    ? event.tickets.every(t => (t.available || 0) <= 0)
    : false;

  // Lo que se lleva al checkout. Vive acá arriba porque lo usan DOS botones: el
  // de la caja de entradas y el de la barra de abajo en celular. Cuando estaba
  // escrito adentro de un solo botón, la barra no podía comprar lo elegido: te
  // mandaba al checkout sin el carrito.
  const estadoCheckout = {
    event: event ? {
      id: event.id,
      title: event.title,
      venue: event.venue,
      location: event.location,
      image: event.image,
      date: event.date,
      isMultiDay,
      entryMode: entryMode || null,
      isFree,
      validDays,
      selectedDayKeys,
      // Preguntas extra del productor: el checkout las pide (29/10).
      customFields: Array.isArray((event as any).customFields) ? (event as any).customFields : [],
    } : null,
    selectedTickets: (event?.tickets || [])
      .filter((tk: any) => (quantities[tk.type] || 0) > 0)
      .map((tk: any) => ({
        type: tk.type,
        price: tk.price,
        quantity: quantities[tk.type],
        days: dayCount,
      })),
  };

  // El precio más barato disponible, para la barra de abajo en celular: es el
  // número que decide si sigue leyendo o se va.
  const precioDesde = (() => {
    const precios = (event?.tickets || [])
      .filter((tk: any) => (Number(tk.available) || 0) > 0)
      .map((tk: any) => Number(tk.price) || 0);
    if (precios.length === 0) return null;
    return Math.min(...precios);
  })();

  // Evento ya finalizado: bloquea la compra aunque entren por URL directa.
  const isFinished = event ? isEventFinished(event) : false;

  if (loading) return <div className="pt-40 text-center">{t.comun.cargando}</div>;
  if (!event) return <div className="pt-40 text-center">{t.evento.noEncontrado}</div>;

  // Deleted events: show not found (buyer should not see them at all)
  if (event.status === 'deleted') {
    return (
      <div className="pt-40 text-center max-w-md mx-auto px-6">
        <AlertTriangle className="w-16 h-16 text-muted-foreground mx-auto mb-4 opacity-50" />
        <h2 className="text-2xl font-heading font-black mb-2">{t.evento.eliminadoTitulo}</h2>
        <p className="text-muted-foreground mb-6">{t.evento.eliminadoBajada}</p>
        <Link to="/eventos">
          <Button variant="outline" className="font-bold border-white/10 hover:border-primary hover:text-primary">
            {t.comun.verOtrosEventos}
          </Button>
        </Link>
      </div>
    );
  }

  const eventDate = event.date?.toDate();

  const handleShare = async () => {
    const url = window.location.href;
    const shareData = {
      title: event.title,
      text: t.evento.shareTexto(event.title),
      url,
    };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
        return;
      }
    } catch {
      // si el usuario cancela el share nativo, no hacemos nada
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      /* noop */
    }
  };

  const pad = (n: number) => String(n).padStart(2, '0');
  const toICSDate = (d: Date) =>
    `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;

  const handleAddToCalendar = () => {
    const start = eventDate && !isNaN(eventDate.getTime()) ? eventDate : new Date();
    const endRaw = (event as any).endDate?.toDate
      ? (event as any).endDate.toDate()
      : new Date(start.getTime() + 3 * 60 * 60 * 1000);
    const end = endRaw && !isNaN(endRaw.getTime()) ? endRaw : new Date(start.getTime() + 3 * 60 * 60 * 1000);
    const esc = (s: string) => (s || '').replace(/\\/g, '\\\\').replace(/,/g, '\\,').replace(/;/g, '\\;').replace(/\n/g, '\\n');
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//ENTRA//Tickets//ES',
      'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT',
      `UID:${event.id || Date.now()}@entratickets`,
      `DTSTAMP:${toICSDate(new Date())}`,
      `DTSTART:${toICSDate(start)}`,
      `DTEND:${toICSDate(end)}`,
      `SUMMARY:${esc(event.title)}`,
      `LOCATION:${esc(`${event.venue || ''}${event.location ? ', ' + event.location : ''}`)}`,
      `DESCRIPTION:${esc(event.description || 'Evento en ENTRÁ')}`,
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(event.title || 'evento').replace(/[^a-zA-Z0-9-_]/g, '_')}.ics`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="pb-20 pt-20">
      {/* Banner — arranca debajo del navbar (h-20), no por detrás */}
      {/* 45vh en celular, 60 en pantalla grande. A 60 la foto se comía más de
          media pantalla del teléfono y empujaba el título, la fecha y el precio
          fuera de la primera mirada. En desktop no cambia nada. */}
      <div className="relative h-[45vh] md:h-[60vh] overflow-hidden">
        {event.image ? (
          <img
            src={event.image}
            alt={event.title}
            className="w-full h-full object-cover"
            referrerPolicy="no-referrer"
          />
        ) : (
          <PosterFallback />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-background via-background/20 to-transparent" />
        <div className="absolute bottom-0 left-0 w-full p-6 md:p-12 max-w-7xl mx-auto right-0">
          <Badge className="orange-gradient border-none font-bold uppercase tracking-widest text-xs px-4 py-1.5 mb-6">
            {event.category}
          </Badge>
          {/* El tamaño baja con el largo del nombre (26/11/2026): un nombre de 60 letras a
              72 px se partía en cuatro renglones y tapaba el afiche. */}
          <h1 className={`${(event.title || '').length > 70 ? 'text-2xl md:text-4xl' : (event.title || '').length > 38 ? 'text-3xl md:text-5xl' : 'text-4xl md:text-7xl'} font-heading font-black tracking-tighter mb-6 max-w-4xl`}>
            {event.title}
          </h1>
          <div className="flex flex-wrap gap-6 text-sm font-bold uppercase tracking-wider">
            <div className="flex items-center gap-2">
              <Calendar className="w-5 h-5 text-primary" />
              {(event as any).isMultiDay && Array.isArray((event as any).days) && (event as any).days.length > 0
                ? (() => {
                    const ds = (event as any).days;
                    const f = (x: any) => {
                      const dt = x?.date?.toDate ? x.date.toDate() : (x?.date?.seconds ? new Date(x.date.seconds * 1000) : null);
                      return dt ? dt.toLocaleDateString(loc, { day: 'numeric', month: 'short' }) : '';
                    };
                    return t.evento.rangoFechas(f(ds[0]), f(ds[ds.length - 1]));
                  })()
                : event.isDateTBD
                ? t.comun.proximamente
                : eventDate?.toLocaleDateString(loc, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            </div>
            <div className="flex items-center gap-2">
              <Clock className="w-5 h-5 text-primary" />
              {(event as any).isMultiDay
                ? t.evento.jornadasCortas((event as any).days?.length || 0)
                : event.isTimeTBD || event.isDateTBD
                ? t.comun.proximamente
                : lang === 'es'
                ? `${eventDate?.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })} hs`
                : eventDate?.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
            </div>
            <div className="flex items-center gap-2">
              <MapPin className="w-5 h-5 text-primary" />
              {event.isVenueTBD
                ? t.comun.lugarPorConfirmar
                : `${event.venue}, ${event.location}`}
            </div>
          </div>
        </div>
      </div>

      {/* En pantalla grande son dos columnas y se ven juntas. En el celular NO hay
          dos columnas: la de entradas caía abajo de todo, así que el que llegaba
          desde el link de Instagram pasaba por la foto, compartir, la descripción,
          las jornadas y un mapa de 320px antes de ver un precio. En celular la
          compra va primero (order-first) y la info después. `pb-28` deja lugar para
          la barra fija de abajo, que si no tapa el final de la página. */}
      <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-3 gap-12 mt-12 pb-28 lg:pb-0">
        {/* Left Column: Info */}
        <div className="lg:col-span-2 space-y-12 order-2 lg:order-1">
          <section>
            <h2 className="text-2xl font-heading font-black mb-6 flex items-center gap-3">
              <Info className="w-6 h-6 text-primary" />
              {t.evento.sobreEvento}
            </h2>
            <p className="text-muted-foreground leading-relaxed text-lg whitespace-pre-line">
              {event.description}
            </p>
          </section>

          {(event as any).isMultiDay && Array.isArray((event as any).days) && (event as any).days.length > 0 && (
            <section>
              <h2 className="text-2xl font-heading font-black mb-6 uppercase tracking-tight text-white flex items-center gap-3">
                <Calendar className="w-6 h-6 text-primary" />
                {t.evento.jornadasTitulo((event as any).days.length)}
              </h2>
              <div className="space-y-3">
                {(event as any).days.map((d: any, i: number) => {
                  const dt = d?.date?.toDate ? d.date.toDate() : (d?.date?.seconds ? new Date(d.date.seconds * 1000) : null);
                  return (
                    <div key={i} className="flex items-center gap-4 glass rounded-2xl border border-white/5 px-5 py-4">
                      <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-primary/15 text-primary font-heading font-black shrink-0">
                        {i + 1}
                      </div>
                      <div className="min-w-0">
                        <p className="font-heading font-black text-white capitalize leading-tight">
                          {dt ? dt.toLocaleDateString(loc, { weekday: 'long', day: 'numeric', month: 'long' }) : t.comun.fechaAConfirmar}
                        </p>
                        {(d?.startTime || d?.endTime) && (
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {t.evento.horaRango(d.startTime || '', d.endTime)}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <section>
            <h2 className="text-2xl font-heading font-black mb-6 uppercase tracking-tight text-white">
              {t.evento.ubicacion}
            </h2>
            <div className="relative glass rounded-3xl h-80 flex items-center justify-center text-muted-foreground overflow-hidden border border-white/5">
              <img 
                src={`https://picsum.photos/seed/${event.venue}/1200/400?blur=5`} 
                alt="Map placeholder" 
                className="w-full h-full object-cover opacity-30"
                referrerPolicy="no-referrer"
              />
              <div className="absolute bg-[#09090b]/90 backdrop-blur-md p-8 rounded-3xl border border-white/10 text-center max-w-sm">
                <p className="font-heading font-black uppercase text-xl text-primary">{event.isVenueTBD ? t.comun.lugarPorConfirmar : event.venue}</p>
                <p className="text-sm text-muted-foreground/80 font-sans mt-2">{event.location}</p>
                {!event.isVenueTBD && (
                  <a 
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.venue + ' ' + event.location)}`} 
                    target="_blank" 
                    rel="noopener noreferrer"
                  >
                    <Button variant="link" className="text-primary hover:text-primary/85 font-black text-xs uppercase tracking-wider mt-4">
                      {t.evento.verMaps} &rarr;
                    </Button>
                  </a>
                )}
              </div>
            </div>
          </section>
          {/* Compartir y agendar son cosas de DESPUÉS de decidir: estaban de primeras,
              arriba de todo, ocupando el lugar más valioso de la pantalla. Nadie
              comparte un evento antes de saber cuánto sale. */}
          <div className="flex flex-wrap gap-3 -mb-4">
            <button
              onClick={handleShare}
              className="flex items-center gap-2 h-11 px-5 rounded-xl bg-white/[0.03] border border-white/10 text-white text-sm font-bold hover:bg-white/[0.06] hover:border-white/20 transition-all"
            >
              {linkCopied ? <Check className="w-4 h-4 text-primary" /> : <Share2 className="w-4 h-4" />}
              {linkCopied ? t.evento.linkCopiado : t.evento.compartir}
            </button>
            <button
              onClick={handleAddToCalendar}
              className="flex items-center gap-2 h-11 px-5 rounded-xl bg-white/[0.03] border border-white/10 text-white text-sm font-bold hover:bg-white/[0.06] hover:border-white/20 transition-all"
            >
              <CalendarPlus className="w-4 h-4" />
              {t.evento.agregarCalendario}
            </button>
          </div>

        </div>

        {/* Right Column: Tickets */}
        <div id="entradas" className="space-y-6 order-1 lg:order-2 scroll-mt-24">
          <Card className="glass p-8 rounded-[2.5rem] border-white/10 sticky top-28 shadow-2xl bg-[#09090b]/80 backdrop-blur-xl">
            {event.status === 'cancelled' ? (
              /* Evento cancelado: compra bloqueada y aviso claro (prioridad
                 sobre "finalizado": un evento cancelado nunca ocurrió) */
              <div className="text-center py-8">
                <div className="w-16 h-16 rounded-full bg-red-500/10 flex items-center justify-center mx-auto mb-4 border border-red-500/20">
                  <AlertTriangle className="w-8 h-8 text-red-500" />
                </div>
                <h3 className="text-xl font-heading font-black uppercase tracking-tight mb-2">{t.evento.canceladoTitulo}</h3>
                <p className="text-[#a0a0aa] text-sm leading-relaxed mb-6 font-sans">
                  {t.evento.canceladoBajada}
                </p>
                <Link to="/eventos">
                  <Button variant="outline" className="font-bold text-xs uppercase tracking-wider border-white/10 hover:border-primary hover:text-primary rounded-xl">
                    {t.comun.verOtrosEventos}
                  </Button>
                </Link>
              </div>
            ) : isFinished ? (
              /* Event already ended: no purchases allowed */
              <div className="text-center py-8">
                <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center mx-auto mb-4 border border-white/10">
                  <Clock className="w-8 h-8 text-zinc-400" />
                </div>
                <h3 className="text-xl font-heading font-black uppercase tracking-tight mb-2">{t.evento.finalizadoTitulo}</h3>
                <p className="text-[#a0a0aa] text-sm leading-relaxed mb-6 font-sans">
                  {t.evento.finalizadoBajada}
                </p>
                <Link to="/eventos">
                  <Button variant="outline" className="font-bold text-xs uppercase tracking-wider border-white/10 hover:border-primary hover:text-primary rounded-xl">
                    {t.comun.verOtrosEventos}
                  </Button>
                </Link>
              </div>
            ) : !isEventActive ? (
              /* Event is paused — block purchases */
              <div className="text-center py-8">
                <div className="w-16 h-16 rounded-full bg-yellow-500/10 flex items-center justify-center mx-auto mb-4 border border-yellow-500/20">
                  <AlertTriangle className="w-8 h-8 text-yellow-500" />
                </div>
                <h3 className="text-xl font-heading font-black uppercase tracking-tight mb-2">{t.evento.pausadoTitulo}</h3>
                <p className="text-[#a0a0aa] text-sm leading-relaxed mb-6 font-sans">
                  {t.evento.pausadoBajada}
                </p>
                <Link to="/eventos">
                  <Button variant="outline" className="font-bold text-xs uppercase tracking-wider border-white/10 hover:border-primary hover:text-primary rounded-xl">
                    {t.comun.verOtrosEventos}
                  </Button>
                </Link>
              </div>
            ) : isSoldOut ? (
              /* Event is sold out */
              <div className="text-center py-8">
                <div className="w-16 h-16 rounded-full bg-red-500/10 flex items-center justify-center mx-auto mb-4 border border-red-500/20">
                  <Ticket className="w-8 h-8 text-red-500" />
                </div>
                <h3 className="text-xl font-heading font-black text-red-500 uppercase tracking-widest mb-2">{t.evento.soldOutTitulo}</h3>
                <p className="text-[#a0a0aa] text-sm leading-relaxed mb-6 font-sans">
                  {t.evento.soldOutBajada}
                </p>
                <Link to="/eventos">
                  <Button variant="outline" className="font-bold text-xs uppercase tracking-wider border-white/10 hover:border-primary hover:text-primary rounded-xl">
                    {t.evento.verCartelera}
                  </Button>
                </Link>
              </div>
            ) : (
              /* Event is active — show ticket selector */
              <>
                <h3 className="text-2xl font-heading font-black uppercase tracking-tight mb-8">
                  {isFree ? t.evento.reservaTuLugar : t.evento.entradas}
                </h3>

                {isPerDay && (
                  <div className="mb-8">
                    <p className="text-[11px] uppercase tracking-widest text-primary font-bold mb-3">{t.evento.elegiDias}</p>
                    <div className="flex flex-wrap gap-2">
                      {eventDays.map((d, i) => {
                        const dt = d?.date?.toDate ? d.date.toDate() : (d?.date?.seconds ? new Date(d.date.seconds * 1000) : null);
                        const active = selectedDays.includes(i);
                        return (
                          <button
                            key={i}
                            type="button"
                            onClick={() => toggleDay(i)}
                            className={`px-3.5 py-2.5 rounded-xl border text-left transition-all ${active ? 'border-primary bg-primary/15 text-white' : 'border-white/10 bg-white/5 text-zinc-300 hover:border-white/20'}`}
                          >
                            <span className="block text-[10px] uppercase tracking-wider opacity-70">{t.evento.diaN(i + 1)}</span>
                            <span className="block text-sm font-heading font-black capitalize">
                              {dt ? dt.toLocaleDateString(loc, { weekday: 'short', day: 'numeric', month: 'short' }) : t.evento.diaN(i + 1)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[10px] text-muted-foreground mt-2">
                      {isFree ? t.evento.reservasSoloDias : t.evento.pagasSoloDias}
                    </p>
                  </div>
                )}

                <div className="space-y-4 mb-8">
                  {event.tickets.map((tk, idx) => {
                    const ticketTypeLower = tk.type.toLowerCase();
                    const isPreSaleTicket = tk.isEarlyBird ||
                                            ticketTypeLower.includes('preventa') || 
                                            ticketTypeLower.includes('pre venta') || 
                                            ticketTypeLower.includes('pre-venta') || 
                                            ticketTypeLower.includes('early') || 
                                            ticketTypeLower.includes('promo') ||
                                            ticketTypeLower.includes('anticipada') ||
                                            ticketTypeLower.includes('lote');
                    
                    const hasAnyPreSale = event.tickets.some(tick => {
                      const ttLower = tick.type.toLowerCase();
                      return tick.isEarlyBird || 
                             ttLower.includes('preventa') || 
                             ttLower.includes('pre venta') || 
                             ttLower.includes('pre-venta') || 
                             ttLower.includes('early') || 
                             ttLower.includes('promo') ||
                             ttLower.includes('anticipada') ||
                             ttLower.includes('lote');
                    });

                    const isVisible = event.officialSaleLaunched 
                      ? !isPreSaleTicket 
                      : (isPreSaleTicket || !hasAnyPreSale);

                    const isTicketSoldOut = (tk.available || 0) <= 0;

                    let statusLabel = t.evento.estadoAbierto;
                    let statusClasses = "text-primary border-primary/20 bg-primary/5";

                    if (isTicketSoldOut) {
                      statusLabel = t.evento.estadoAgotado;
                      statusClasses = "text-red-400 border-red-500/20 bg-red-950/10";
                    } else if (isPreSaleTicket && event.officialSaleLaunched) {
                      statusLabel = t.evento.estadoFinalizado;
                      statusClasses = "text-zinc-500 border-white/5 bg-white/[0.02]";
                    } else if (!isVisible) {
                      statusLabel = t.evento.estadoProximaTanda;
                      statusClasses = "text-zinc-400 border-white/10 bg-white/5";
                    } else if (quedanPocas(tk) !== null) {
                      // El número real de lo que queda de esta tanda (src/lib/stock.ts).
                      statusLabel = t.evento.estadoQuedan(quedanPocas(tk) as number);
                      statusClasses = "text-orange-400 border-orange-500/20 bg-orange-950/10";
                    }

                    return (
                      <div 
                        key={idx} 
                        className={`p-5 rounded-2xl border ${isTicketSoldOut ? 'border-white/5 opacity-50 bg-white/[0.01]' : 'border-white/10 bg-white/[0.02] hover:border-primary/20'} transition-all`}
                      >
                        <div className="flex justify-between items-start gap-4">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-heading font-black text-lg text-white uppercase tracking-tight">
                                {tk.type}
                              </span>
                              {tk.isEarlyBird && (
                                <span className="text-[8px] font-sans font-extrabold tracking-widest bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded">
                                  EARLY BIRD
                                </span>
                              )}
                            </div>
                            
                            <span className="text-[9px] font-sans font-bold tracking-widest px-2.5 py-0.5 rounded-full border inline-block uppercase mt-1.5 transform scale-90 origin-left leading-none">
                              <span className={statusClasses}>{statusLabel}</span>
                            </span>

                            <div className="text-primary font-heading font-black text-2xl pt-2">
                              {isFree ? t.comun.gratis : formatCurrency(Number(tk.price) || 0)}
                            </div>
                          </div>

                          <div className="flex items-center gap-3 bg-black/40 rounded-xl p-1.5 border border-white/5 self-end mt-2">
                            <Button
                              variant="ghost"
                              size="icon"
                              disabled={!isVisible || isTicketSoldOut}
                              className="w-8 h-8 rounded-lg hover:bg-primary/20 hover:text-primary disabled:opacity-35"
                              onClick={() => updateQty(tk.type, -1)}
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </Button>
                            <span className="font-heading font-black text-base min-w-[20px] text-center text-white">
                              {quantities[tk.type] || 0}
                            </span>
                            <Button
                              variant="ghost"
                              size="icon"
                              disabled={!isVisible || isTicketSoldOut || (quantities[tk.type] || 0) >= Math.min(tk.available, 4)}
                              className="w-8 h-8 rounded-lg hover:bg-primary/20 hover:text-primary disabled:opacity-35"
                              onClick={() => updateQty(tk.type, 1)}
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-6 border-t border-white/10 space-y-4">
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground/80 font-medium font-sans">{t.comun.subtotal}</span>
                      <span className="font-bold text-white font-sans">{formatCurrency(subtotalVal)}</span>
                    </div>
                    {subtotalVal > 0 && (
                      <div className="space-y-1.5 border-t border-white/5 pt-2">
                        {/* Con comisión 0% no se lista un cargo de $0: se muestra
                            solo lo que realmente se cobra. */}
                        {feeEntraConIva > 0 && (
                          <div className="flex justify-between text-xs text-muted-foreground/75 font-sans">
                            <span>{t.evento.cargoServicio}</span>
                            <span>{formatCurrency(feeEntraConIva)}</span>
                          </div>
                        )}
                        <div className="flex justify-between text-xs text-muted-foreground/75 font-sans">
                          <span>{t.evento.costoProcesador}</span>
                          <span>{formatCurrency(processorFee)}</span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="border-t border-white/5 pt-3 flex justify-between items-end">
                    <div>
                      <div className="text-[10px] uppercase tracking-[0.2em] text-[#a0a0aa] font-bold font-sans">
                        {isFree ? t.evento.reserva : t.evento.totalFinal} ({totalQty} {t.evento.entradasCount(Number(totalQty))}{isPerDay ? ` · ${t.evento.diasCount(dayCount)}` : ''})
                      </div>
                      <div className="text-3xl font-heading font-black orange-text-gradient mt-1">
                        {isFree ? t.comun.gratis : formatCurrency(finalCalculatedTotal)}
                      </div>
                    </div>
                    <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-primary rounded-xl">
                      <Share2 className="w-5 h-5" />
                    </Button>
                  </div>

                  {needsDays && Number(totalQty) > 0 && (
                    <p className="text-[11px] text-center text-orange-400 font-bold uppercase tracking-wide">
                      {t.evento.elegiUnDia}
                    </p>
                  )}

                  <Link
                    to="/checkout"
                    state={estadoCheckout}
                    className={(totalQty === 0 || needsDays) ? "pointer-events-none" : ""}
                  >
                    <Button
                      disabled={totalQty === 0 || needsDays}
                      className="w-full h-16 orange-gradient border-none font-heading font-black text-2xl uppercase tracking-wider rounded-xl disabled:opacity-50 disabled:grayscale"
                    >
                      {isFree ? t.evento.botonReservar : t.evento.botonComprar}
                      <ChevronRight className="ml-2 w-6 h-6" />
                    </Button>
                  </Link>
                  <p className="text-xs text-center text-muted-foreground leading-relaxed font-sans">
                    {isFree ? t.evento.notaReserva : t.evento.notaCompra}
                  </p>
                </div>
              </>
            )}
          </Card>
        </div>
      </div>

      {/* BARRA DE COMPRA EN CELULAR.
          Antes decía siempre "Desde $8.000" y el botón solo hacía scroll hasta la
          caja de entradas: elegías dos entradas, tocabas COMPRAR y te llevaba sin
          el carrito, mostrando un precio que no era el tuyo. Ahora es la misma
          compra que el botón de arriba: mientras no elegiste nada muestra el precio
          más barato y te lleva al selector; apenas elegís, muestra CUÁNTAS y CUÁNTO
          y te manda al checkout con eso.
          Solo en celular (en desktop la caja ya queda fija al costado) y solo si se
          puede comprar: con el evento cancelado, terminado, pausado o agotado no
          aparece, para no ofrecer lo que no se puede dar. */}
      {isEventActive && !isFinished && !isSoldOut && event.status !== 'cancelled' && (
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-white/10 bg-[#09090b]/95 backdrop-blur-xl px-4 py-3 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[10px] font-sans font-bold uppercase tracking-widest text-muted-foreground truncate">
              {totalQty > 0
                ? t.evento.entradasElegidas(totalQty)
                : (isFree ? t.comun.gratis : t.evento.desde)}
            </p>
            <p className="font-heading font-black text-lg text-white truncate">
              {isFree
                ? ''
                : totalQty > 0
                ? formatCurrency(finalCalculatedTotal)
                : (precioDesde ? formatCurrency(precioDesde) : '')}
            </p>
          </div>

          {totalQty > 0 ? (
            <Link
              to="/checkout"
              state={estadoCheckout}
              className={needsDays ? "pointer-events-none shrink-0" : "shrink-0"}
            >
              <Button
                disabled={needsDays}
                className="h-12 px-7 orange-gradient border-none text-white rounded-xl font-heading font-black uppercase text-xs tracking-wide disabled:opacity-50"
              >
                {needsDays ? t.evento.elegiUnDia : (isFree ? t.evento.reservar : t.evento.comprar)}
              </Button>
            </Link>
          ) : (
            <a href="#entradas" className="shrink-0">
              <Button className="h-12 px-7 orange-gradient border-none text-white rounded-xl font-heading font-black uppercase text-xs tracking-wide">
                {t.evento.elegiEntradas}
              </Button>
            </a>
          )}
        </div>
      )}
    </div>
  );
}

