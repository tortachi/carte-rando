// Ce que l'on sait des règles pour une nuit sous la tente, et l'ajout d'un bivouac à la main.
import { useMemo, useState } from 'react';
import { avisBivouac, creerBivouac, TITRES_AVIS } from '../lib/bivouac';
import type { PoiSurTrace, Randonnee, Reglages } from '../types';

/** `bref` : la règle générale, la même partout, est écrite une seule fois ailleurs. */
export function AvisBivouac({ rando, d, reglages, bref = false }: { rando: Randonnee; d: number; reglages: Reglages; bref?: boolean }) {
  const avis = useMemo(() => avisBivouac(rando, d, reglages), [rando.ligne, rando.profil, rando.zones, rando.sorties, d, reglages]);
  return (
    <span className={avis.etat === 'interdit' ? 'trop' : 'note'}>
      <strong>{TITRES_AVIS[avis.etat]}.</strong> {bref && avis.etat === 'libre' ? 'Règle générale plus bas.' : avis.texte}{avis.lien && <> <a href={avis.lien} target="_blank" rel="noopener noreferrer">Source</a></>}
    </span>
  );
}

export function AjouterBivouac({ rando, reglages, total, surAjouter }: { rando: Randonnee; reglages: Reglages; total: number; surAjouter: (p: PoiSurTrace) => void }) {
  const [km, setKm] = useState('');
  const d = Math.round(Number(km.replace(',', '.')) * 10) * 100;
  const valide = km !== '' && d > 100 && d < total - 100;
  return (
    <details className="fiche">
      <summary>⛺ Choisir moi-même un bivouac</summary>
      <div className="ligne">
        <label>Au km<input type="number" min="0.2" max={(total / 1000).toFixed(1)} step="0.1" value={km} onChange={(e) => setKm(e.target.value)} /></label>
        <button type="button" className="btn" disabled={!valide} onClick={() => { surAjouter(creerBivouac(rando, d)); setKm(''); }}>Ajouter cette nuit</button>
      </div>
      {valide && <p><AvisBivouac rando={rando} d={d} reglages={reglages} /></p>}
    </details>
  );
}
