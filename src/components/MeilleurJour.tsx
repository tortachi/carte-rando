// Quel jour partir, d'après la prévision ; départ à la fraîche les jours chauds.
import { useMemo } from 'react';
import { departAuFrais } from '../lib/chaleur';
import { formaterJour, instantA } from '../lib/dates';
import type { Etape } from '../lib/etapes';
import { positionA } from '../lib/geo';
import { meilleursDeparts } from '../lib/meilleurJour';
import { fuseauDe } from '../lib/territoires';
import { formaterHeure, soleil } from '../lib/temps';
import type { Randonnee, Reglages } from '../types';

export function QuelJour({ rando, reglages, surChoisir }: { rando: Randonnee; reglages: Reglages; surChoisir: (date: string) => void }) {
  const { ligne, profil, pois, nuits, meteo } = rando;
  const departs = useMemo(() => meilleursDeparts({ ligne, profil, pois, nuits, meteo }, reglages), [ligne, profil, pois, nuits, meteo, reglages]);
  return (
    <details className="fiche">
      <summary>Quel jour partir ?</summary>
      {!departs.length ? <p className="note">Aucune prévision ne couvre toute la rando. Actualisez les données, à moins de 16 jours du départ.</p> : (
        <>
          <ol className="liste">
            {departs.slice(0, 5).map((d) => (
              <li key={d.date} className="ligne">
                <span><strong>{formaterJour(d.date)}</strong><small>{d.risques.length ? `à surveiller : ${d.risques.join(', ')}` : 'rien à signaler'}</small></span>
                <button type="button" className="btn" aria-pressed={rando.depart === d.date} onClick={() => surChoisir(d.date)}>Choisir</button>
              </li>
            ))}
          </ol>
          <p className="note">Du plus beau au moins beau, selon l’orage, la pluie, le vent, le froid et la chaleur. Au-delà de 5 jours, la prévision est peu sûre.</p>
        </>
      )}
    </details>
  );
}

const enHeures = (d: Date, fuseau?: string) => {
  const [h, m] = formaterHeure(d, fuseau).split(':').map(Number);
  return h! + m! / 60;
};
const direHeure = (h: number) => `${Math.floor(h)} h${h % 1 ? ' 30' : ''}`;

/** Rien quand il fait bon : un conseil seulement les jours de chaleur. */
export function DepartAuFrais({ rando, etapes }: { rando: Randonnee; etapes: Etape[] }) {
  const fuseau = fuseauDe(rando.ligne[0]!);
  const depart = rando.heureDepart ?? '08:00';
  const heureDepart = Number(depart.slice(0, 2)) + Number(depart.slice(3)) / 60;
  return etapes.map((e) => {
    const tmax = e.prevision?.jour.tmax ?? null;
    const lever = soleil(positionA(rando.ligne, e.a), instantA(e.date, '12:00', fuseau))?.lever;
    const frais = lever && !e.repos && departAuFrais(tmax, e.temps.heures, heureDepart, enHeures(lever, fuseau));
    return frais ? <p key={e.date} className="alerte">{formaterJour(e.date)}, jusqu’à {Math.round(tmax!)} °C : partez vers {direHeure(frais)} pour marcher au frais.</p> : null;
  });
}
