// Résultat de la mesure en cours, au bas de la carte.
import { useEffect, useState } from 'react';
import { lireRelief } from '../lib/db';
import { altitudesIgn } from '../lib/elevation';
import { noter } from '../lib/erreurs';
import { direMesure } from '../lib/mesure';
import type { Position } from '../types';

interface Props {
  points: Position[];
  /** Parcours ouvert : son relief, gardé sur le téléphone, donne l'altitude sans réseau. */
  ligne: Position[] | undefined;
  ici: Position | null;
  surPoints: (p: Position[] | null) => void;
}

async function altitudeDe(p: Position, ligne: Position[] | undefined): Promise<number | null> {
  const gardee = ligne && (await lireRelief(ligne))?.altitude(p);
  if (gardee != null || !navigator.onLine) return gardee ?? null;
  return (await altitudesIgn([p]))[0] ?? null;
}

export default function Mesure({ points, ligne, ici, surPoints }: Props) {
  const [altitudes, setAltitudes] = useState(new Map<Position, number | null>());
  const dernier = points.at(-1);
  useEffect(() => {
    if (!dernier) return;
    let abandonne = false;
    const garder = (a: number | null) => !abandonne && setAltitudes((m) => new Map(m).set(dernier, a));
    void altitudeDe(dernier, ligne).then(garder, (e) => {
      noter('altitude d’un point', e);
      garder(null);
    });
    return () => {
      abandonne = true;
    };
  }, [dernier, ligne]);

  return (
    <div className="avisfond" role="status">
      {points.length ? direMesure(points, points.map((p) => altitudes.get(p)), ici).map((l) => <div key={l}>{l}</div>) : 'Touchez la carte : altitude, distance et direction.'}
      {points.length > 0 && <small className="note">Distances à vol d’oiseau.</small>}
      <div className="ligne">
        {points.length > 0 && <button type="button" className="btn" onClick={() => surPoints(points.slice(0, -1))}>Retirer le dernier</button>}
        <button type="button" className="btn" onClick={() => surPoints(null)}>Fermer</button>
      </div>
    </div>
  );
}
