// Une journée ou une nuit de prévision, en deux lignes.
import { aSurveiller, decrireTemps, risquesNuit, type Prevision } from '../lib/meteo';
import type { MeteoNuit } from '../types';

const entier = (n: number) => String(Math.round(n)).replace('-', '−');

export default function LigneMeteo({ prevision, incertaine = false }: { prevision: Prevision; incertaine?: boolean }) {
  const { alt, jour: j } = prevision;
  const risques = aSurveiller(j);
  const details = [
    j.zero != null && `il gèle au-dessus de ${(Math.round(j.zero / 100) * 100).toLocaleString('fr-FR')} m`,
    // Le vent n'y change rien : redire presque la même température encombrerait.
    j.ressenti != null && j.tmin !== null && j.tmin - j.ressenti >= 4 && j.ressenti < 5 && `ressenti ${entier(j.ressenti)} °C`,
    j.uv != null && j.uv >= 3 && `UV ${entier(j.uv)}`,
  ].filter(Boolean);
  return (
    <span className={risques.length ? 'meteo risque' : 'meteo'}>
      {decrireTemps(j.code)}
      {j.tmin !== null && j.tmax !== null && ` · ${entier(j.tmin)} à ${entier(j.tmax)} °C`}
      {j.rafales !== null && ` · rafales ${entier(j.rafales)} km/h`}
      {j.pluie !== null && j.pluie >= 0.1 && ` · ${j.pluie.toFixed(j.pluie < 10 ? 1 : 0).replace('.', ',')} mm`}
      {j.proba !== null && j.proba >= 20 && ` · précipitations ${j.proba} %`}
      <small>à {alt.toLocaleString('fr-FR')} m{details.map((x) => ` · ${x}`)}{risques.length > 0 && ` · ⚠ ${risques.join(', ')}`}{prevision.incomplete && ' · ⚠ prévision incomplète'}{incertaine && ' · prévue 4 jours à l’avance ou plus : peu sûre'}</small>
    </span>
  );
}

export function LigneNuit({ nuit }: { nuit: MeteoNuit }) {
  const risques = risquesNuit(nuit);
  return (
    <span className={risques.length ? 'meteo risque' : 'meteo'}>
      🌙 Nuit : environ {entier(nuit.tmin)} °C · rafales {entier(nuit.rafales)} km/h{nuit.pluie >= 0.1 && ` · ${nuit.pluie.toFixed(nuit.pluie < 10 ? 1 : 0).replace('.', ',')} mm`}
      {risques.length > 0 && <small>⚠ {risques.join(', ')}</small>}
    </span>
  );
}
