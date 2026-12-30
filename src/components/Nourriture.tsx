// Nourriture à porter : quoi acheter, où, et le poids dans le sac chaque matin.
import Icone from './Icone';
import { memo, useMemo } from 'react';
import { formaterJour } from '../lib/dates';
import { direRepas, prevoirVivres } from '../lib/nourriture';
import { direHoraires } from '../lib/ravitaillement';
import type { Complet, Randonnee, Reglages } from '../types';

const km = (m: number) => (m / 1000).toFixed(1).replace('.', ',');
const kilos = (x: number) => `${x.toFixed(1).replace('.', ',')} kg`;
const GRAMMES = [500, 600, 700, 800, 900, 1000];

function Nourriture({ rando, reglages, surReglages }: { rando: Randonnee; reglages: Reglages; surReglages: (r: Reglages) => void }) {
  const { commerces, signalements, pois, nuits, ligne, profil, depart } = rando;
  const v = useMemo(() => prevoirVivres({ commerces, signalements, pois, nuits, ligne, profil, depart } satisfies Complet<typeof prevoirVivres>, reglages), [commerces, signalements, pois, nuits, ligne, profil, depart, reglages]);
  if (!v) return null;
  const pire = Math.max(0, ...v.achats.map((a) => a.kg));
  return (
    <details className="fiche">
      <summary><Icone nom="repas" /><span>Nourriture à porter : jusqu’à {kilos(pire)} par personne</span></summary>
      <div className="ligne">
        <label>Par personne et par jour
          <select value={reglages.nourritureG} onChange={(e) => surReglages({ ...reglages, nourritureG: Number(e.target.value) })}>
            {[...new Set([...GRAMMES, reglages.nourritureG])].sort((a, b) => a - b).map((g) => <option key={g} value={g}>{g} g</option>)}
          </select>
        </label>
      </div>
      <label className="coche"><input type="checkbox" checked={reglages.repasRefuge} onChange={(e) => surReglages({ ...reglages, repasRefuge: e.target.checked })} /><span>Je mange dans les refuges gardés où je dors<small className="note"> repas du soir et petit-déjeuner, à réserver</small></span></label>
      <h4>À acheter</h4>
      <ul className="liste">
        {v.achats.map((a, i) => {
          const suivant = v.achats[i + 1]?.commerce;
          const date = v.jours[a.jour]!.date;
          return (
            <li key={i}>
              <strong>{a.commerce ? `🛒 km ${km(a.commerce.d)} · ${a.commerce.nom}` : '🎒 Avant de partir'} : {kilos(a.kg)}</strong>
              <small>{direRepas(a.repas)} · pour tenir jusqu’{suivant ? `au km ${km(suivant.d)}` : 'à l’arrivée'}</small>
              {a.commerce && (
                <small>
                  {rando.depart && `Passage le ${formaterJour(date)} · `}{a.commerce.horaires ? direHoraires(a.commerce.horaires) : 'horaires inconnus : appelez avant'}
                </small>
              )}
              {a.commerce && rando.depart && new Date(`${date}T12:00:00Z`).getUTCDay() === 0 && <small className="trop">⚠ Un dimanche : beaucoup d’épiceries ferment.</small>}
              {!a.commerce && v.surPlace && <small>Épicerie près du départ : {v.surPlace.nom}</small>}
            </li>
          );
        })}
      </ul>
      {v.jours.length > 1 && (
        <>
          <h4>Dans le sac le matin</h4>
          <ul>{v.jours.map((j, i) => <li key={j.date}>Jour {i + 1}, km {km(j.de)} : <strong>{kilos(j.kg)}</strong></li>)}</ul>
        </>
      )}
      {v.auRefuge.length > 0 && <p className="note">Repas pris sur place : {v.auRefuge.join(', ')}. Vérifiez que le refuge est gardé à vos dates.</p>}
      <p className="note">Estimation, sans l’eau ni le gaz. 700 g convient à des aliments plutôt secs ; comptez plus avec des produits frais, par grand froid ou pour de grosses journées. Gardez une ration de secours : une épicerie peut être fermée. L’appli ne cherche les commerces qu’à 1 km du parcours.</p>
    </details>
  );
}

export default memo(Nourriture);
