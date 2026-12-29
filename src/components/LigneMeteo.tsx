// Une journée de prévision, en deux lignes.
import { aSurveiller, decrireTemps } from '../lib/meteo';
import type { MeteoJour } from '../types';

const entier = (n: number) => String(Math.round(n)).replace('-', '−');

export default function LigneMeteo({ prevision }: { prevision: { alt: number; jour: MeteoJour } }) {
  const { alt, jour: j } = prevision;
  const risques = aSurveiller(j);
  return (
    <span className={risques.length ? 'meteo risque' : 'meteo'}>
      {decrireTemps(j.code)}
      {j.tmin !== null && j.tmax !== null && ` · ${entier(j.tmin)} à ${entier(j.tmax)} °C`}
      {j.rafales !== null && ` · rafales ${entier(j.rafales)} km/h`}
      {j.pluie !== null && j.pluie >= 0.1 && ` · ${j.pluie.toFixed(j.pluie < 10 ? 1 : 0).replace('.', ',')} mm`}
      {j.proba !== null && j.proba >= 20 && ` · précipitations ${j.proba} %`}
      <small>à {alt.toLocaleString('fr-FR')} m{risques.length > 0 && ` · ⚠ ${risques.join(', ')}`}</small>
    </span>
  );
}
