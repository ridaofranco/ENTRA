// ============================================================================
// MI PLATA · la pestaña del panel donde el productor ve su plata y la retira
// ============================================================================
// Las cuentas las hace el servidor (api/_cobros.ts, vía /api/organizador): el
// navegador solo muestra. Así nadie puede "verse" más saldo editando la página,
// y los datos bancarios nunca viajan enteros al navegador.

import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Wallet, Clock, CheckCircle2, Landmark, DollarSign, Bitcoin, Loader2,
  ArrowDownToLine, Info, AlertTriangle, X, Hourglass,
} from 'lucide-react';
import { auth } from '@/src/lib/firebase';
import { formatCurrency } from '@/src/lib/utils';

type Metodo = 'ars' | 'usd' | 'cripto';

interface Resumen {
  eventos: Array<{
    eventId: string; titulo: string; fin: number | null; entradas: number;
    enMercadoPago: number; cobradoPorEntra: number; liberaEl: number | null; disponible: boolean;
  }>;
  retiros: Array<{ id: string; amount: number; status: string; metodo: Metodo | null; createdAt: number | null; nota: string }>;
  totales: { enMercadoPago: number; cobradoPorEntra: number; retenido: number; pedido: number; pagado: number; disponible: number };
  mpConectado: boolean;
  datosCobro: null | { metodo: Metodo; titular: string; cuit: string; destino: string; banco: string; red: string };
  reglas: { diasRetencion: number; retiroMinimo: number };
}

interface RetiroAdmin {
  id: string; organizerEmail: string; amount: number; status: string; createdAt: number | null; nota: string;
  datos: { metodo: Metodo; titular: string; cuit: string; cbuAlias?: string; banco?: string; red?: string; direccion?: string };
}

const METODOS: Array<{ id: Metodo; titulo: string; detalle: string; Icono: typeof Landmark }> = [
  { id: 'ars', titulo: 'Pesos', detalle: 'A tu CBU, CVU o alias', Icono: Landmark },
  { id: 'usd', titulo: 'Dólares', detalle: 'A tu cuenta en dólares', Icono: DollarSign },
  { id: 'cripto', titulo: 'Cripto', detalle: 'USDT o USDC a tu billetera', Icono: Bitcoin },
];

async function llamar(action: string, extra: Record<string, unknown> = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error('Iniciá sesión de nuevo.');
  const token = await user.getIdToken();
  const r = await fetch('/api/organizador', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ action, ...extra }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data?.error || 'No se pudo completar. Probá de nuevo.');
  return data;
}

const fecha = (ms: number | null) =>
  ms ? new Date(ms).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' }) : 'sin fecha';

const ESTADO_RETIRO: Record<string, { texto: string; clase: string }> = {
  pedido: { texto: 'En proceso', clase: 'text-amber-400 bg-amber-500/10' },
  pagado: { texto: 'Pagado', clase: 'text-emerald-400 bg-emerald-500/10' },
  rechazado: { texto: 'Rechazado', clase: 'text-red-400 bg-red-500/10' },
};

export default function MiPlata({ isAdmin }: { isAdmin: boolean }) {
  const [data, setData] = useState<Resumen | null>(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(true);
  const [editando, setEditando] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState('');

  const cargar = useCallback(async () => {
    setError('');
    try {
      setData(await llamar('cobros-resumen'));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  const retirar = async () => {
    setEnviando(true);
    setError('');
    try {
      const r = await llamar('cobros-retiro');
      setConfirmando(false);
      setAviso(`Listo. Pediste retirar ${formatCurrency(r.amount)}. Te avisamos cuando esté transferido.`);
      await cargar();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setEnviando(false);
    }
  };

  if (cargando) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="w-8 h-8 text-orange-500 animate-spin" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="text-center py-20 space-y-4">
        <AlertTriangle className="w-10 h-10 text-zinc-600 mx-auto" />
        <p className="text-zinc-400">{error || 'No se pudo cargar tu plata.'}</p>
        <button onClick={cargar} className="text-orange-500 font-bold text-sm">Probar de nuevo</button>
      </div>
    );
  }

  const t = data.totales;
  const sinVentas = data.eventos.length === 0;
  const puedeRetirar = t.disponible > 0 && !!data.datosCobro;

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
      {aviso && (
        <div className="flex items-start gap-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 rounded-2xl p-4 text-sm">
          <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
          <span className="flex-grow">{aviso}</span>
          <button onClick={() => setAviso('')} aria-label="Cerrar"><X className="w-4 h-4" /></button>
        </div>
      )}
      {error && (
        <div className="flex items-start gap-3 bg-red-500/10 border border-red-500/20 text-red-300 rounded-2xl p-4 text-sm">
          <AlertTriangle className="w-5 h-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* ── Lo principal: cuánto puede retirar ── */}
      <div className="bg-gradient-to-br from-orange-500/10 to-orange-600/5 border border-orange-500/20 rounded-3xl p-6">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs font-bold uppercase tracking-widest text-orange-400">Disponible para retirar</span>
          <div className="bg-orange-500/20 p-2 rounded-xl"><Wallet className="w-4 h-4 text-orange-500" /></div>
        </div>
        <p className="text-4xl font-black text-orange-500">{formatCurrency(t.disponible)}</p>
        <div className="mt-5 flex flex-col sm:flex-row gap-3">
          <button
            disabled={!puedeRetirar}
            onClick={() => setConfirmando(true)}
            className="flex items-center justify-center gap-2 px-6 py-3 rounded-2xl font-bold text-sm bg-orange-500 text-white disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ArrowDownToLine className="w-4 h-4" /> Retirar
          </button>
          {!data.datosCobro && (
            <p className="text-xs text-zinc-400 self-center">Para retirar, primero cargá abajo a dónde querés cobrar.</p>
          )}
        </div>
      </div>

      {/* ── Las otras cifras ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Retenido', valor: t.retenido, ayuda: `Se libera ${data.reglas.diasRetencion} días después de cada evento`, Icono: Clock },
          { label: 'En proceso', valor: t.pedido, ayuda: 'Retiros que estamos transfiriendo', Icono: Hourglass },
          { label: 'Retirado', valor: t.pagado, ayuda: 'Transferido a tu cuenta', Icono: CheckCircle2 },
          { label: 'Mercado Pago', valor: t.enMercadoPago, ayuda: 'Te llegó directo a tu cuenta, no pasa por ENTRÁ', Icono: Landmark },
        ].map(({ label, valor, ayuda, Icono }) => (
          <div key={label} className="bg-white/5 border border-white/10 rounded-2xl p-4 min-w-0">
            <div className="flex items-center gap-2 text-zinc-400 mb-2">
              <Icono className="w-4 h-4 flex-shrink-0" />
              <span className="text-[11px] font-bold uppercase tracking-wider">{label}</span>
            </div>
            <p className="text-xl font-black">{formatCurrency(valor)}</p>
            <p className="text-[11px] text-zinc-500 mt-1 leading-snug">{ayuda}</p>
          </div>
        ))}
      </div>

      {/* ── A dónde cobra ── */}
      <div className="bg-white/5 rounded-3xl border border-white/10 p-5">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div className="min-w-0">
            <h3 className="font-black text-lg">A dónde cobrás</h3>
            <p className="text-xs text-zinc-500 mt-0.5">Elegís cómo te llega: pesos, dólares o cripto.</p>
          </div>
          {data.datosCobro && !editando && (
            <button onClick={() => setEditando(true)} className="text-orange-500 font-bold text-sm flex-shrink-0">Cambiar</button>
          )}
        </div>
        {data.datosCobro && !editando ? (
          <div className="text-sm space-y-1">
            <p className="font-bold">{METODOS.find((m) => m.id === data.datosCobro!.metodo)?.titulo}</p>
            <p className="text-zinc-400">{data.datosCobro.titular} · {data.datosCobro.cuit}</p>
            <p className="text-zinc-400 break-all">
              {data.datosCobro.metodo === 'cripto' ? `${data.datosCobro.red} · ` : ''}
              {data.datosCobro.destino}
              {data.datosCobro.banco ? ` · ${data.datosCobro.banco}` : ''}
            </p>
          </div>
        ) : (
          <FormDatos
            alGuardar={async () => { setEditando(false); setAviso('Guardamos tus datos de cobro.'); await cargar(); }}
            alCancelar={data.datosCobro ? () => setEditando(false) : undefined}
          />
        )}
      </div>

      {/* ── Por evento ── */}
      {sinVentas ? (
        <div className="text-center py-14 space-y-3">
          <Wallet className="w-10 h-10 text-zinc-600 mx-auto" />
          <h3 className="text-lg font-bold text-zinc-400">Todavía no hay ventas</h3>
          <p className="text-zinc-500 text-sm">Cuando vendas entradas, acá vas a ver cuánto te corresponde de cada evento.</p>
        </div>
      ) : (
        <div className="bg-white/5 rounded-3xl border border-white/10 overflow-hidden">
          <div className="p-5 border-b border-white/10">
            <h3 className="font-black text-lg">Por evento</h3>
            <p className="text-xs text-zinc-500 mt-0.5">Lo tuyo, sin la comisión ni el costo del cobro (los paga el comprador).</p>
          </div>
          <div className="divide-y divide-white/5">
            {data.eventos.map((e) => {
              const total = e.enMercadoPago + e.cobradoPorEntra;
              return (
                <div key={e.eventId} className="p-5 flex items-center justify-between gap-4">
                  <div className="min-w-0 flex-grow">
                    <p className="font-bold text-sm truncate">{e.titulo}</p>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      {e.entradas} entrada{e.entradas === 1 ? '' : 's'} · {fecha(e.fin)}
                    </p>
                  </div>
                  <div className="flex-shrink-0 text-right">
                    <p className="font-black">{formatCurrency(total)}</p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      {e.cobradoPorEntra === 0
                        ? 'En tu Mercado Pago'
                        : e.disponible
                          ? 'Disponible'
                          : e.liberaEl ? `Se libera el ${fecha(e.liberaEl)}` : 'Retenido'}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Retiros ── */}
      {data.retiros.length > 0 && (
        <div className="bg-white/5 rounded-3xl border border-white/10 overflow-hidden">
          <div className="p-5 border-b border-white/10"><h3 className="font-black text-lg">Tus retiros</h3></div>
          <div className="divide-y divide-white/5">
            {data.retiros.map((r) => {
              const est = ESTADO_RETIRO[r.status] || ESTADO_RETIRO.pedido;
              return (
                <div key={r.id} className="p-5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="font-bold text-sm">{formatCurrency(r.amount)}</p>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      {fecha(r.createdAt)}{r.nota ? ` · ${r.nota}` : ''}
                    </p>
                  </div>
                  <span className={`text-[11px] font-bold px-3 py-1 rounded-full flex-shrink-0 ${est.clase}`}>{est.texto}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex items-start gap-3 text-xs text-zinc-500 px-1">
        <Info className="w-4 h-4 flex-shrink-0 mt-0.5" />
        <p>
          {data.mpConectado
            ? 'Tenés Mercado Pago conectado: esas ventas te llegan directo. Acá se acumula lo que cobra ENTRÁ por vos.'
            : 'Como no conectaste Mercado Pago, tus ventas las cobra ENTRÁ y quedan acá hasta que las retires.'}
          {' '}La plata de cada evento queda retenida hasta {data.reglas.diasRetencion} días después de que termina, por si hay que devolver entradas.
        </p>
      </div>

      {isAdmin && <RetirosAdmin />}

      {/* ── Confirmar retiro ── */}
      <AnimatePresence>
        {confirmando && data.datosCobro && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
            onClick={() => !enviando && setConfirmando(false)}
          >
            <motion.div
              initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 16, opacity: 0 }}
              className="bg-zinc-900 border border-white/10 rounded-3xl p-6 w-full max-w-sm space-y-4"
              onClick={(ev) => ev.stopPropagation()}
            >
              <h3 className="font-black text-xl">¿Retirar {formatCurrency(t.disponible)}?</h3>
              <p className="text-sm text-zinc-400">
                Te llega en {METODOS.find((m) => m.id === data.datosCobro!.metodo)?.titulo.toLowerCase()}, a nombre de{' '}
                {data.datosCobro.titular}. Te avisamos cuando esté transferido.
              </p>
              <div className="flex gap-3">
                <button
                  disabled={enviando}
                  onClick={() => setConfirmando(false)}
                  className="flex-1 py-3 rounded-2xl font-bold text-sm bg-white/5 border border-white/10"
                >
                  Cancelar
                </button>
                <button
                  disabled={enviando}
                  onClick={retirar}
                  className="flex-1 py-3 rounded-2xl font-bold text-sm bg-orange-500 text-white flex items-center justify-center gap-2"
                >
                  {enviando ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Sí, retirar'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ─── Formulario de datos de cobro ──────────────────────────────────────────

function FormDatos({ alGuardar, alCancelar }: { alGuardar: () => void; alCancelar?: () => void }) {
  const [metodo, setMetodo] = useState<Metodo>('ars');
  const [f, setF] = useState({ titular: '', cuit: '', cbuAlias: '', banco: '', red: 'TRC20', direccion: '' });
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const set = (k: keyof typeof f) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF((p) => ({ ...p, [k]: e.target.value }));

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setGuardando(true);
    setError('');
    try {
      await llamar('cobros-datos', { datos: { metodo, ...f } });
      alGuardar();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  };

  const input = 'w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 text-sm focus:outline-none focus:border-orange-500/50';

  return (
    <form onSubmit={guardar} className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        {METODOS.map(({ id, titulo, detalle, Icono }) => (
          <button
            type="button"
            key={id}
            onClick={() => setMetodo(id)}
            className={`rounded-2xl border p-3 text-left min-w-0 ${
              metodo === id ? 'border-orange-500 bg-orange-500/10' : 'border-white/10 bg-white/5'
            }`}
          >
            <Icono className={`w-4 h-4 mb-1 ${metodo === id ? 'text-orange-500' : 'text-zinc-400'}`} />
            <p className="font-bold text-sm">{titulo}</p>
            <p className="text-[11px] text-zinc-500 leading-snug hidden sm:block">{detalle}</p>
          </button>
        ))}
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        <input className={input} placeholder="Nombre del titular" value={f.titular} onChange={set('titular')} />
        <input className={input} placeholder="CUIT, CUIL o documento" value={f.cuit} onChange={set('cuit')} />
        {metodo === 'cripto' ? (
          <>
            <select className={input} value={f.red} onChange={set('red')}>
              <option value="TRC20">USDT · red Tron (TRC20)</option>
              <option value="ERC20">USDT · red Ethereum (ERC20)</option>
              <option value="POLYGON">USDC · red Polygon</option>
              <option value="BEP20">USDT · red BNB (BEP20)</option>
            </select>
            <input className={input} placeholder="Dirección de tu billetera" value={f.direccion} onChange={set('direccion')} />
          </>
        ) : (
          <>
            <input
              className={input}
              placeholder={metodo === 'usd' ? 'CBU de tu cuenta en dólares' : 'CBU, CVU o alias'}
              value={f.cbuAlias}
              onChange={set('cbuAlias')}
            />
            <input className={input} placeholder="Banco o billetera (opcional)" value={f.banco} onChange={set('banco')} />
          </>
        )}
      </div>

      {metodo === 'cripto' && (
        <p className="text-xs text-amber-400/90">Revisá bien la red: si la dirección es de otra red, la plata se pierde.</p>
      )}
      {error && <p className="text-sm text-red-400">{error}</p>}

      <div className="flex gap-3">
        {alCancelar && (
          <button type="button" onClick={alCancelar} className="px-5 py-3 rounded-2xl font-bold text-sm bg-white/5 border border-white/10">
            Cancelar
          </button>
        )}
        <button
          type="submit"
          disabled={guardando}
          className="px-6 py-3 rounded-2xl font-bold text-sm bg-orange-500 text-white flex items-center gap-2 disabled:opacity-60"
        >
          {guardando && <Loader2 className="w-4 h-4 animate-spin" />} Guardar
        </button>
      </div>
    </form>
  );
}

// ─── Para ENTRÁ: los retiros que hay que transferir ────────────────────────

function RetirosAdmin() {
  const [lista, setLista] = useState<RetiroAdmin[] | null>(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState('');

  const cargar = useCallback(async () => {
    try {
      setLista((await llamar('cobros-admin-lista')).retiros);
    } catch (e: any) {
      setError(e.message);
    }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const marcar = async (id: string, estado: 'pagado' | 'rechazado') => {
    const nota = estado === 'rechazado' ? window.prompt('¿Por qué se rechaza? (lo ve el productor)') || '' : '';
    if (estado === 'rechazado' && !nota) return;
    if (estado === 'pagado' && !window.confirm('¿Ya transferiste este retiro?')) return;
    setOcupado(id);
    try {
      await llamar('cobros-admin-marcar', { id, estado, nota });
      await cargar();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setOcupado('');
    }
  };

  const abiertos = (lista || []).filter((r) => r.status === 'pedido');

  return (
    <div className="bg-white/5 rounded-3xl border border-orange-500/30 overflow-hidden">
      <div className="p-5 border-b border-white/10">
        <h3 className="font-black text-lg">Retiros pedidos (solo ENTRÁ)</h3>
        <p className="text-xs text-zinc-500 mt-0.5">Transferí y marcalo como pagado. El productor lo ve en su pantalla.</p>
      </div>
      {error && <p className="p-5 text-sm text-red-400">{error}</p>}
      {lista === null ? (
        <div className="p-5"><Loader2 className="w-5 h-5 text-orange-500 animate-spin" /></div>
      ) : abiertos.length === 0 ? (
        <p className="p-5 text-sm text-zinc-500">No hay retiros para transferir.</p>
      ) : (
        <div className="divide-y divide-white/5">
          {abiertos.map((r) => (
            <div key={r.id} className="p-5 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="font-black">{formatCurrency(r.amount)}</p>
                  <p className="text-xs text-zinc-500 truncate">{r.organizerEmail} · {fecha(r.createdAt)}</p>
                </div>
                <span className="text-[11px] font-bold uppercase text-zinc-400 flex-shrink-0">
                  {METODOS.find((m) => m.id === r.datos?.metodo)?.titulo}
                </span>
              </div>
              <div className="text-xs text-zinc-300 bg-black/30 rounded-xl p-3 break-all space-y-0.5">
                <p>{r.datos?.titular} · {r.datos?.cuit}</p>
                <p>{r.datos?.metodo === 'cripto' ? `${r.datos.red} · ${r.datos.direccion}` : `${r.datos?.cbuAlias}${r.datos?.banco ? ` · ${r.datos.banco}` : ''}`}</p>
              </div>
              <div className="flex gap-2">
                <button
                  disabled={ocupado === r.id}
                  onClick={() => marcar(r.id, 'pagado')}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-500/20 text-emerald-300"
                >
                  Marcar pagado
                </button>
                <button
                  disabled={ocupado === r.id}
                  onClick={() => marcar(r.id, 'rechazado')}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-white/5 text-zinc-400"
                >
                  Rechazar
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
