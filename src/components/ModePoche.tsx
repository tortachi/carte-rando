// Écran noir et appuis bloqués pendant que le GPS tourne ; on sort par un appui long, au relâchement.
import { useEffect, useRef, useState } from 'react';
import type { Suivi } from '../hooks/useSuivi';
import { formaterDistance, formaterDuree } from '../lib/temps';

export const APPUI_LONG_MS = 1500;
/** Attente après le relâchement : le « clic » qu'il produit doit tomber sur l'écran noir, pas dessous. */
export const DELAI_SORTIE_MS = 300;

interface Props {
  suivi: Suivi;
  but: { nom: string; metres: number; heures: number };
  surSortir: () => void;
}

export default function ModePoche({ suivi, but, surSortir }: Props) {
  const minuterie = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Minuterie à part : « pointerleave » suit « pointerup » au doigt et ne doit pas annuler la sortie.
  const sortie = useRef<ReturnType<typeof setTimeout>>(undefined);
  const appuiAssezLong = useRef(false);
  const [pret, setPret] = useState(false);

  function appuyer() {
    clearTimeout(minuterie.current);
    appuiAssezLong.current = false;
    setPret(false);
    minuterie.current = setTimeout(() => {
      appuiAssezLong.current = true;
      setPret(true);
    }, APPUI_LONG_MS);
  }

  function lacher() {
    clearTimeout(minuterie.current);
    if (!appuiAssezLong.current) return;
    appuiAssezLong.current = false;
    sortie.current = setTimeout(surSortir, DELAI_SORTIE_MS);
  }

  useEffect(() => {
    // Le plein écran évite les barres du navigateur ; l'iPhone ne le propose pas.
    void document.documentElement.requestFullscreen?.().catch(() => {});
    return () => {
      clearTimeout(minuterie.current);
      clearTimeout(sortie.current);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, []);

  const etat = suivi.hors
    ? `⚠ HORS DU TRACÉ : ${Math.round(suivi.ecart ?? 0)} m`
    : suivi.message || (suivi.actif ? 'Sur le tracé' : 'GPS arrêté');

  return (
    <div className={suivi.hors ? 'poche hors' : 'poche'} role="dialog" aria-modal="true" aria-label="Mode poche" onContextMenu={(e) => e.preventDefault()}>
      <p className="heure">{new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</p>
      <p className="etat" role="status">{etat}</p>
      <p>{but.nom}<br />{formaterDistance(but.metres)} · {formaterDuree(but.heures)}</p>
      <p className="note">Ne verrouillez pas le téléphone : le GPS s’arrêterait.</p>
      <button
        type="button"
        autoFocus
        onPointerDown={appuyer}
        onPointerUp={lacher}
        onPointerLeave={lacher}
        onPointerCancel={lacher}
        onKeyDown={(e) => e.key === 'Escape' && surSortir()}
      >
        {pret ? 'Relâchez pour sortir' : 'Maintenir pour sortir'}
      </button>
    </div>
  );
}
