import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  ShieldCheck, Smartphone, Check, Lock, ChevronDown,
  BarChart3, HelpCircle, ArrowRight, Layers
} from 'lucide-react';
import { WhatsAppIcon } from '@/src/components/icons/WhatsAppIcon';
import PortadaOrganizadores from '@/src/components/PortadaOrganizadores';

const whatsappNumber = '5491171540675';
const whatsappUrl = `https://wa.me/${whatsappNumber}?text=Hola!%20Quiero%20vender%20mis%20eventos%20con%20ENTRÁ`;

// Real-time door control logs mockup simulation
const initialLogs = [
  { id: '1', name: 'Facundo R.', ticket: 'ENTRÁ-0491', status: 'VALIDADO', time: 'hace 2s' },
  { id: '2', name: 'Martina G.', ticket: 'ENTRÁ-1280', status: 'VALIDADO', time: 'hace 15s' },
  { id: '3', name: 'Julián M.', ticket: 'ENTRÁ-0922', status: 'VALIDADO', time: 'hace 45s' },
];

export default function Productores() {
  const [logs, setLogs] = useState(initialLogs);

  // Simple clean simulation of alive logs for B2B feeling
  useEffect(() => {
    const timer = setInterval(() => {
      const names = ['Sofía L.', 'Valentin P.', 'Camila T.', 'Lucas M.', 'Felipe N.', 'Clara S.'];
      const randomName = names[Math.floor(Math.random() * names.length)];
      const randomTicket = `ENTRÁ-${Math.floor(1000 + Math.random() * 9000)}`;
      
      setLogs(prev => [
        { 
          id: Date.now().toString(), 
          name: randomName, 
          ticket: randomTicket, 
          status: 'VALIDADO', 
          time: 'ahora' 
        },
        ...prev.slice(0, 3)
      ]);
    }, 7000);

    return () => clearInterval(timer);
  }, []);

  return (
    <div className="bg-[#09090b] text-foreground min-h-screen pb-20 pt-28">
      {/* 1. HERO — Technical, operational & premium */}
      <section className="max-w-7xl mx-auto px-6 mb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          
          {/* Left info column */}
          <div className="lg:col-span-7">
            {/* La línea chica va dentro del h1 para que el título de la página diga qué es
                (ticketera para productores), no solo la frase de marca. */}
            <h1 className="text-5xl sm:text-6xl md:text-7xl font-heading font-black tracking-tighter uppercase text-white" style={{ lineHeight: '0.9' }}>
              <span className="block text-[10px] font-sans font-black tracking-[0.3em] leading-normal text-primary mb-5">
                Ticketera para productores de eventos
              </span>
              Plataforma para <br />
              <span className="orange-text-gradient">vender entradas</span>
            </h1>

            <p className="text-lg md:text-xl text-muted-foreground font-sans max-w-xl leading-relaxed mt-8">
              Cargás tu evento sin costo y vendés las entradas con un link. Quien compra recibe la entrada por mail y no tiene que bajar ninguna aplicación. El día del evento validás cada QR desde el celular y la base de compradores te la podés descargar.
            </p>

            <div className="flex flex-col sm:flex-row gap-3 mt-8">
              {/* El CTA principal ya no manda a WhatsApp: el alta es de un clic y el
                  evento igual pasa por revisión antes de publicarse. WhatsApp queda
                  como la salida del que tiene una duda, no como la puerta de entrada. */}
              <Link to="/crear-evento" className="w-full sm:w-auto">
                <Button className="w-full sm:w-auto h-14 px-10 orange-gradient border-none text-white text-base rounded-xl transition-all hover:brightness-110 font-heading font-black uppercase tracking-wide">
                  Crear mi evento
                </Button>
              </Link>
              <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="w-full sm:w-auto">
                <Button variant="outline" className="w-full sm:w-auto h-14 px-10 rounded-xl bg-white/[0.03] border border-white/10 text-white text-base hover:bg-white/[0.06] hover:border-white/20 transition-all font-heading font-black uppercase tracking-wide gap-2.5">
                  <WhatsAppIcon className="w-5 h-5" />
                  Tengo una duda
                </Button>
              </a>
            </div>
          </div>
          {/* Right visual terminal simulation column (Operation real - scan counts) */}
          <div className="lg:col-span-5">
            <div className="glass rounded-[2rem] border-white/10 p-6 relative overflow-hidden bg-white/[0.01]">
              <div className="flex justify-between items-center pb-4 border-b border-white/5 mb-6">
                <div>
                  <h4 className="font-heading font-bold uppercase text-xs tracking-wider text-white">CONTROL DE PUERTA</h4>
                  <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-mono">PUERTA 1 · DISPOSITIVOS ACTIVOS</p>
                </div>
                <Badge className="bg-primary/10 text-primary border-primary/20 uppercase tracking-widest text-[9px] font-mono">
                  Sincronizado
                </Badge>
              </div>

              {/* Metrics visualizer block */}
              <div className="grid grid-cols-2 gap-4 mb-6">
                <div className="bg-white/[0.02] border border-white/5 rounded-xl p-4 text-center">
                  <p className="text-[9px] uppercase tracking-widest text-muted-foreground font-sans font-bold">Acreditados</p>
                  <p className="text-3xl font-heading font-black text-white mt-1">128</p>
                </div>
                <div className="bg-white/[0.02] border border-white/5 rounded-xl p-4 text-center">
                  <p className="text-[9px] uppercase tracking-widest text-muted-foreground font-sans font-bold">Capacidad</p>
                  <p className="text-3xl font-heading font-black text-primary mt-1">64%</p>
                </div>
              </div>

              {/* Dynamic checkins logs feed */}
              <div className="space-y-3">
                <p className="text-[9px] uppercase tracking-widest text-muted-foreground font-mono font-bold mb-1">Registro en vivo:</p>
                <div className="divide-y divide-white/5 font-mono text-xs h-[232px] overflow-hidden">
                  <AnimatePresence initial={false}>
                    {logs.map((log) => (
                      <motion.div
                        key={log.id}
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.3 }}
                        className="py-3 flex items-center justify-between"
                      >
                        <div className="flex items-center gap-2.5">
                          <div className="w-2 h-2 rounded-full bg-emerald-500" />
                          <div>
                            <p className="font-bold text-white leading-none mb-1">{log.name}</p>
                            <p className="text-[9px] text-muted-foreground/60">{log.ticket}</p>
                          </div>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] font-bold text-emerald-500 uppercase tracking-wider bg-emerald-950/20 border border-emerald-500/20 px-2 py-0.5 rounded">
                            {log.status}
                          </span>
                          <p className="text-[8px] text-muted-foreground/40 mt-1">{log.time}</p>
                        </div>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. QUÉ TE DA (concreto, sin épica) */}
      <section className="max-w-7xl mx-auto px-6 py-16 border-t border-white/5">
        <div className="mb-16">
          <span className="block text-[10px] font-bold text-primary uppercase tracking-[0.2em] font-sans">Para productores</span>
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-heading font-black tracking-tighter uppercase text-white mt-5" style={{ lineHeight: '1.15' }}>
            Qué incluye ENTRÁ
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[
            {
              title: "La puerta",
              desc: "En la puerta escaneás cada QR con el celular. Cada entrada se valida una sola vez y en el panel ves quién entró y a qué hora."
            },
            {
              title: "Las entradas",
              desc: "La entrada le llega al comprador por mail, con su QR y un PDF, y en la puerta la muestra desde el celular sin bajar ninguna aplicación. Si la transfiere, el QR viejo deja de servir, así que una captura reenviada no entra dos veces."
            },
            {
              title: "El cobro",
              desc: "Si conectás tu cuenta de Mercado Pago desde el panel, la plata de cada venta entra directo ahí en el momento y no pasa por ENTRÁ. Los costos de servicio y de procesamiento los paga el comprador y los ve antes de pagar."
            },
            {
              title: "Tus compradores",
              desc: "En el panel tenés quién compró, cuándo y qué entrada, y lo podés exportar para avisarles de tu próxima fecha."
            },
            {
              title: "El panel",
              desc: "Desde el mismo panel cargás el evento, armás los tipos de entrada con su cupo, creás códigos de descuento y mandás cortesías."
            },
            {
              title: "La página del evento",
              desc: "La página de venta muestra tu flyer, tu nombre como organizador y los datos de tu evento, y la compartís con tu propio link."
            }
          ].map((item, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 15 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.05 }}
            >
              <Card className="glass p-8 rounded-3xl border-white/5 hover:border-primary/20 transition-all duration-300 h-full flex flex-col justify-between space-y-6 bg-white/[0.01]">
                <div className="space-y-4">
                  <h3 className="font-heading font-black text-xl text-white uppercase tracking-tight">
                    {item.title}
                  </h3>
                  <p className="text-sm text-muted-foreground leading-relaxed font-sans">
                    {item.desc}
                  </p>
                </div>
              </Card>
            </motion.div>
          ))}
        </div>
      </section>

      {/* 3. CÓMO EMPEZÁS (Vertical, clean step design, high background contrast) */}
      <section className="bg-black py-24 border-y border-white/5 my-12">
        <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-5">
            <span className="block text-[10px] font-bold text-primary uppercase tracking-[0.3em] font-sans">PROCESO</span>
            <h2 className="text-3xl sm:text-4xl md:text-5xl font-heading font-black tracking-tighter uppercase text-white mt-5" style={{ lineHeight: '1.15' }}>
              Cómo empezás
            </h2>
            <p className="text-muted-foreground font-sans text-sm max-w-sm leading-relaxed mt-6">
              Te creás la cuenta desde la web y cargás el evento vos, sin llamadas previas. Si te trabás en algún paso, nos escribís por WhatsApp.
            </p>
          </div>

          <div className="lg:col-span-7 space-y-6">
            {[
              "Creás tu cuenta y activás el panel de productor.",
              "Cargás tu evento.",
              "Compartís el link del evento. Tu público compra sin crearse una cuenta y recibe la entrada por mail.",
              "El día del evento escaneás los QR en la puerta desde el celular."
            ].map((step, idx) => (
              <motion.div
                key={idx}
                initial={{ opacity: 0, x: 20 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ delay: idx * 0.1 }}
                className="flex gap-6 items-start p-6 rounded-2xl bg-white/[0.01] border border-white/5"
              >
                <span className="font-heading font-black text-4xl text-primary leading-none">
                  {(idx + 1).toString().padStart(2, '0')}
                </span>
                <p className="font-heading font-bold text-lg md:text-xl text-white pt-1">
                  {step}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. PRECIOS EXPLICADO & BENEFICIOS LISTS (Clean, transparent, premium) */}
      <section className="max-w-7xl mx-auto px-6 py-16 space-y-16">
        <div className="text-center max-w-2xl mx-auto">
          <span className="block text-[10px] font-bold text-primary uppercase tracking-[0.3em] font-sans">Cobros</span>
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-heading font-black tracking-tighter uppercase text-white mt-5" style={{ lineHeight: '1.15' }}>
            Cómo se cobra
          </h2>
          <p className="text-muted-foreground font-sans text-sm leading-relaxed mt-6">
            El precio que ponés a cada entrada es el que cobrás. Con tu Mercado Pago conectado, cada venta entra directo a tu cuenta en el momento del pago y queda disponible en los plazos de tu Mercado Pago. El cargo por servicio y el procesamiento del pago los paga el comprador, que los ve desglosados antes de pagar.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-5xl mx-auto">
          {/* Prices visual layout */}
          <Card className="glass p-8 rounded-3xl border-white/5 bg-white/[0.01] space-y-6">
            <h3 className="text-lg font-heading font-bold text-primary uppercase tracking-wider">
              Quién paga qué
            </h3>
            <ul className="space-y-4 text-sm text-muted-foreground font-sans font-medium">
              <li className="flex gap-3 items-start">
                <Check className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
                <span><strong>El organizador</strong> pone el precio de cada entrada y cobra ese precio completo. La comisión no se descuenta de lo que cobrás.</span>
              </li>
              <li className="flex gap-3 items-start">
                <Check className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
                <span><strong>El comprador</strong> paga los costos de servicio y de procesamiento, y en la pantalla de pago los ve separados del precio de la entrada.</span>
              </li>
            </ul>
          </Card>

          {/* Included Features layout */}
          <Card className="glass p-8 rounded-3xl border-white/5 bg-white/[0.01] space-y-6">
            <h3 className="text-lg font-heading font-bold text-primary uppercase tracking-wider font-sans">
              Qué incluye, sin costo extra
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm text-muted-foreground font-sans">
              {[
                "Publicación ilimitada",
                "QR para cada entrada",
                "Control de acceso integrado",
                "Cupos que se actualizan con cada venta",
                "Descuentos y cortesías",
                "Transferencia oficial",
                "Exportar base de datos",
                "Soporte por WhatsApp"
              ].map((feat, i) => (
                <div key={i} className="flex gap-2 items-center">
                  <Check className="w-3.5 h-3.5 text-primary flex-shrink-0" />
                  <span>{feat}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </section>

      {/* Guías por tipo de evento y por ciudad, y cómo comparar ticketeras (antes era una
          línea con cinco enlaces debajo del botón final). */}
      <PortadaOrganizadores variante="productores" />

      {/* 5. CTA — minimal, bold, huge text */}
      <section className="bg-black py-32 border-t border-white/5 text-center px-6">
        <div className="max-w-4xl mx-auto">
          <Badge className="orange-gradient border-none text-white uppercase tracking-widest text-[10px] px-4 py-1.5 font-heading font-black">
            Para empezar
          </Badge>
          <h2 className="text-3xl sm:text-4xl md:text-6xl font-heading font-black tracking-tighter uppercase text-white mt-6" style={{ lineHeight: '1.15' }}>
            Cargá tu evento
          </h2>
          <p className="text-muted-foreground font-sans text-sm max-w-md mx-auto leading-relaxed mt-6">
            Crear la cuenta y cargar el evento no tiene costo. Antes de publicarlo lo revisamos, y desde la primera venta cobrás el precio completo de cada entrada.
          </p>
          <div className="flex flex-col sm:flex-row sm:flex-wrap justify-center gap-3 mt-10 max-w-md mx-auto sm:max-w-none">
            <Link to="/crear-evento" className="w-full sm:w-auto">
              <Button className="w-full sm:w-auto h-16 px-10 orange-gradient border-none text-white text-lg rounded-xl transition-all hover:brightness-110 font-heading font-black uppercase tracking-wide">
                Crear mi evento
              </Button>
            </Link>
            <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="w-full sm:w-auto">
              <Button variant="outline" className="w-full sm:w-auto h-16 px-10 rounded-xl bg-white/[0.03] border border-white/10 text-white text-lg hover:bg-white/[0.06] hover:border-white/20 transition-all font-heading font-black uppercase tracking-wide gap-2.5">
                <WhatsAppIcon className="w-5 h-5" />
                Tengo una duda
              </Button>
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
