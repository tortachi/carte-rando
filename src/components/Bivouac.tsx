// Ce que l'on sait des règles pour une nuit sous la tente, et l'ajout d'un bivouac à la main.
import Icone from './Icone';
import { useMemo, useState } from 'react';
import { avisBivouac, creerBivouac, joursPossibles, TITRES_AVIS } from '../lib/bivouac';
import { interditsLocaux, REGLES_LOCALES_RELEVEES_LE } from '../lib/reglesLocales';
import type { Complet, PoiSurTrace, Randonnee, Reglages } from '../types';

/** `bref` : la règle générale (sans source propre), la même partout, est écrite une seule fois ailleurs. */
export function AvisBivouac({ rando, d, reglages, bref = false }: { rando: Randonnee; d: number; reglages: Reglages; bref?: boolean }) {
  const { ligne, profil, zones, sorties, depart, nuits } = rando;
  const avis = useMemo(() => avisBivouac({ ligne, profil, zones, sorties, depart, nuits } satisfies Complet<typeof avisBivouac>, d, reglages), [ligne, profil, zones, sorties, depart, nuits, d, reglages]);
  return (
    <span className={avis.etat === 'interdit' ? 'trop' : 'note'}>
      <strong>{TITRES_AVIS[avis.etat]}.</strong> {bref && avis.etat === 'libre' && !avis.lien ? 'Règle générale plus bas.' : avis.texte}{avis.lien && <> <a href={avis.lien} target="_blank" rel="noopener noreferrer">Source</a></>}
    </span>
  );
}

/** Où un arrêté local interdit la tente : à savoir avant de choisir ses nuits. */
export function InterditsLocaux({ rando }: { rando: Randonnee }) {
  const { ligne } = rando;
  const jours = joursPossibles(rando)?.join();
  // Le nombre de jours compte, pas les nuits choisies : cocher une case ne refait pas le calcul.
  const liste = useMemo(() => interditsLocaux({ ligne }, jours?.split(',') ?? null), [ligne, jours]);
  const km = (m: number) => (m / 1000).toFixed(1).replace('.', ',');
  if (!liste.length) return null;
  return (
    <details className="fiche">
      <summary>⛔ Bivouac interdit localement ({liste.length})</summary>
      <ul className="liste">
        {liste.map(({ regle, de, a }) => (
          <li key={`${regle.nom}/${de}`}>
            <strong>{a > de ? `Du km ${km(de)} au km ${km(a)}` : `Vers le km ${km(de)}`} · {regle.nom}</strong>
            <small>{regle.texte[0]!.toUpperCase() + regle.texte.slice(1)} <a href={regle.lien} target="_blank" rel="noopener noreferrer">Source</a></small>
          </li>
        ))}
      </ul>
      <p className="note">Règles relevées le {REGLES_LOCALES_RELEVEES_LE.split('-').reverse().join('/')}, limites approximatives. D’autres communes ont pu prendre un arrêté : lisez les panneaux.</p>
    </details>
  );
}

export function AjouterBivouac({ rando, reglages, total, surAjouter }: { rando: Randonnee; reglages: Reglages; total: number; surAjouter: (p: PoiSurTrace) => void }) {
  const [km, setKm] = useState('');
  const d = Math.round(Number(km.replace(',', '.')) * 10) * 100;
  const valide = km !== '' && d > 100 && d < total - 100;
  return (
    <details className="fiche">
      <summary><Icone nom="tente" /><span>Choisir moi-même un bivouac</span></summary>
      <div className="ligne">
        <label>Au km<input type="number" min="0.2" max={(total / 1000).toFixed(1)} step="0.1" value={km} onChange={(e) => setKm(e.target.value)} /></label>
        <button type="button" className="btn" disabled={!valide} onClick={() => { surAjouter(creerBivouac(rando, d)); setKm(''); }}>Ajouter cette nuit</button>
      </div>
      {valide && <p><AvisBivouac rando={rando} d={d} reglages={reglages} /></p>}
    </details>
  );
}
