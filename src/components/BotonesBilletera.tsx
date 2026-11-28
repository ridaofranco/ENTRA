import { useEffect, useState } from 'react';
import { motion } from 'motion/react';

/**
 * «Agregar a Apple Wallet» y «Agregar a Google Wallet» en «Mis entradas».
 * Copia del de PASE (repo pase, src/components/BotonesBilletera.tsx).
 *
 * No muestra nada hasta que el servidor dice que están prendidos (/api/wallet/estado,
 * con los mismos interruptores que el mail: ENTRA_WALLET_GOOGLE / ENTRA_WALLET_APPLE).
 * Con los dos apagados esa ruta da 404 y la página queda exactamente como estaba.
 *
 * Los botones son los OFICIALES (Google: public/wallet/google/<idioma>.svg; Apple:
 * public/wallet/apple/<idioma>-borde.svg, ver PARA-FRANCO/entra-wallet). No se redibujan.
 * Primero va el de la billetera del celular que se está usando.
 */
export type IdiomaBilletera = 'es' | 'en' | 'pt' | 'fr' | 'it';

const BAJADA: Record<IdiomaBilletera, string> = {
  es: 'Guardala en el celular y tenela a mano en la puerta, aunque no tengas señal.',
  en: 'Save it on your phone and have it ready at the door, even with no signal.',
  pt: 'Salve no celular e tenha em mãos na entrada, mesmo sem sinal.',
  fr: "Enregistrez-le sur votre téléphone et gardez-le à portée de main à l'entrée, même sans réseau.",
  it: "Salvalo sul telefono e tienilo a portata di mano all'ingresso, anche senza rete.",
};
const ALT = {
  apple: { es: 'Agregar a Apple Wallet', en: 'Add to Apple Wallet', pt: 'Adicionar à Carteira da Apple', fr: 'Ajouter à Apple Wallet', it: 'Aggiungi a Apple Wallet' },
  google: { es: 'Agregar a la Billetera de Google', en: 'Add to Google Wallet', pt: 'Adicionar à Carteira do Google', fr: 'Ajouter à Google Wallet', it: 'Aggiungi a Google Wallet' },
} as const;

export function idiomaBilletera(x?: string | null): IdiomaBilletera {
  const cand = (x || (typeof navigator !== 'undefined' ? navigator.language : '') || 'es').toLowerCase().slice(0, 2);
  return (['es', 'en', 'pt', 'fr', 'it'] as const).includes(cand as IdiomaBilletera) ? (cand as IdiomaBilletera) : 'es';
}

let cache: Promise<{ google: boolean; apple: boolean }> | null = null;
function estado() {
  cache ??= fetch('/api/wallet/estado')
    .then((r) => (r.ok ? r.json() : { google: false, apple: false }))
    .catch(() => ({ google: false, apple: false }));
  return cache;
}

const esApple = () => typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);

export function BotonesBilletera({ codigo, idioma }: { codigo: string; idioma: IdiomaBilletera }) {
  const [on, setOn] = useState<{ google: boolean; apple: boolean } | null>(null);
  useEffect(() => { estado().then(setOn); }, []);
  if (!on || (!on.google && !on.apple) || !codigo) return null;

  const t = encodeURIComponent(codigo);
  const apple = on.apple && (
    <a key="apple" href={`/api/wallet/apple?t=${t}&lang=${idioma}`} aria-label={ALT.apple[idioma]} style={{ display: 'inline-block', lineHeight: 0 }}>
      <img src={`/wallet/apple/${idioma}-borde.svg`} alt={ALT.apple[idioma]} style={{ height: 48, width: 'auto', display: 'block' }} />
    </a>
  );
  const google = on.google && (
    <a key="google" href={`/api/wallet/google?t=${t}&lang=${idioma}`} aria-label={ALT.google[idioma]} style={{ display: 'inline-block', lineHeight: 0 }}>
      <img src={`/wallet/google/${idioma}.svg`} alt={ALT.google[idioma]} style={{ height: 48, width: 'auto', display: 'block' }} />
    </a>
  );
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="px-6 pb-6 text-center"
    >
      <div className="flex flex-wrap gap-3 justify-center items-center">
        {esApple() ? [apple, google] : [google, apple]}
      </div>
      <p className="text-xs text-zinc-400 mt-2.5 mx-auto max-w-[360px] leading-relaxed">{BAJADA[idioma]}</p>
    </motion.div>
  );
}
