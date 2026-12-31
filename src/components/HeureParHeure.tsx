// La journée de marche heure par heure : ce qu'il fera, là où l'on sera.
import { useMemo } from 'react';
import { direRisques, endroitsDe, heuresDeMarche } from '../lib/heures';
import { decrireTemps } from '../lib/meteo';
import type { Randonnee, Reglages } from '../types';

interface Props {
  rando: Randonnee;
  reglages: Reglages;
  date: string;
  de: number;
  a: number;
  /** Heure de départ : 8,5 pour 8 h 30. */
  depart: number;
}

const entier = (n: number) => String(Math.round(n)).replace('-', '−');
const mm = (n: number) => n.toFixed(1).replace('.', ',');

export default function HeureParHeure({ rando, reglages, date, de, a, depart }: Props) {
  const { profil, meteo, lieux, pois, ligne } = rando;
  const heures = useMemo(() => heuresDeMarche({ profil, meteo }, reglages, date, de, a, depart), [profil, meteo, reglages, date, de, a, depart]);
  const risques = useMemo(() => direRisques(heures, endroitsDe({ lieux, pois, ligne })), [heures, lieux, pois, ligne]);
  if (!heures.length) return null;
  return (
    <div className="heures">
      {risques.map((r) => <p key={r} className="alerte">{r}</p>)}
      <details>
        <summary>Météo heure par heure</summary>
        <table>
          <thead><tr><th scope="col">Heure</th><th scope="col">Temps</th><th scope="col">Pluie</th><th scope="col">Vent</th><th scope="col">Où</th></tr></thead>
          <tbody>
            {heures.map((h) => {
              const [signe, ...mots] = decrireTemps(h.code).split(' ');
              return (
                <tr key={h.h}>
                  <th scope="row">{h.h} h</th>
                  <td>
                    <span title={mots.join(' ')} aria-label={mots.join(' ')} role="img">{h.code === null ? '?' : signe}</span> {h.t === null ? '' : `${entier(h.t)}°`}
                    {h.t !== null && h.ressenti !== null && h.t - h.ressenti >= 3 && <small>ressenti {entier(h.ressenti)}°</small>}
                  </td>
                  <td>
                    {(h.neige ?? 0) >= 0.1 ? `${mm(h.neige!)} cm de neige` : h.pluie === null ? '?' : h.pluie >= 0.1 ? `${mm(h.pluie)} mm` : '–'}
                    {(h.proba ?? 0) >= 20 && <small>{h.proba} %</small>}
                  </td>
                  <td>{h.rafales === null ? '?' : entier(h.rafales)}</td>
                  <td>km {mm(h.a / 1000)}{h.alt !== null && <small>{entier(h.alt)} m</small>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="note">À votre allure, pauses comprises. Températures ramenées à l’altitude où vous serez ; rafales en km/h.</p>
      </details>
    </div>
  );
}
