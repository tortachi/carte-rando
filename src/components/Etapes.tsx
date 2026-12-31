// Les journées de marche, avec la nuit et la météo prévue de chacune.
import { memo, useMemo } from 'react';
import { REGLE_FRANCE } from '../lib/bivouac';
import { formaterInstant, formaterJour, instantA } from '../lib/dates';
import { ensoleillement } from '../lib/ensoleillement';
import { arriveeDeNuit, estBivouac, estGarde, etapesDe } from '../lib/etapes';
import { positionA } from '../lib/geo';
import type { Relief } from '../lib/relief';
import { fuseauDe, ignPossible } from '../lib/territoires';
import { altitudeA, departLimite, direDetour, formaterDistance, formaterDuree, formaterHeure, PART_PAUSES } from '../lib/temps';
import type { Complet, Randonnee, Reglages } from '../types';
import { AvisBivouac } from './Bivouac';
import { meteoNuit, peuSure, vieille } from '../lib/meteo';
import { CoteEtape } from './Cotation';
import HeureParHeure from './HeureParHeure';
import LigneMeteo, { LigneNuit } from './LigneMeteo';
import Soleil from './Soleil';

/** « 08:30 » : 8,5. */
const heures = (h: string): number => Number(h.slice(0, 2)) + Number(h.slice(3, 5)) / 60;

function Etapes({ rando, reglages, relief }: { rando: Randonnee; reglages: Reglages; relief: Relief | null }) {
  const { ligne, profil, pois, nuits, depart, meteo } = rando;
  const etapes = useMemo(() => etapesDe({ ligne, profil, pois, nuits, depart, meteo } satisfies Complet<typeof etapesDe>, reglages), [ligne, profil, pois, nuits, depart, meteo, reglages]);
  const heure = rando.heureDepart ?? '08:00';
  // L'heure du parcours, pas celle du téléphone : on prépare souvent La Réunion depuis la métropole.
  const fuseau = fuseauDe(rando.ligne[0]!);
  const decale = fuseau !== undefined && etapes[0] !== undefined && instantA(etapes[0].date, heure, fuseau).getTime() !== instantA(etapes[0].date, heure).getTime();
  const soleils = useMemo(
    () => etapes.map((e) => relief && ensoleillement(relief, ligne, profil, e.de, e.a, instantA(e.date, heure, fuseau), reglages)),
    [relief, ligne, profil, etapes, heure, fuseau, reglages],
  );

  return (
    <>
      <ol className="etapes">
        {etapes.map((etape, i) => {
          const { id, nom, date, a, temps: t, detour, prevision, repos } = etape;
          const nuitTombee = arriveeDeNuit(rando, etape);
          const limite = !repos && departLimite(positionA(rando.ligne, a), date, t.heures);
          // Dans un refuge gardé, le temps de la nuit importe peu.
          const dehors = id !== 'arrivee' && !rando.pois.some((p) => p.id === id && estGarde(p));
          const nuit = dehors ? meteoNuit(rando.meteo, date, a, altitudeA(rando.profil, a)) : null;
          return (
            <li key={date}>
              <strong>{formaterJour(date)} · {id === 'arrivee' ? nom : `${repos ? 'repos, ' : ''}nuit : ${nom}`}</strong>
              {repos ? <span>Jour de repos sur place.</span> : <span>{formaterDistance(t.metres)} · + {t.plus} m · − {t.moins} m · {formaterDuree(t.heures)} de marche, {formaterDuree(t.heures * (1 + PART_PAUSES))} avec les pauses{direDetour(detour) && ` · ${direDetour(detour)}`}</span>}
              {!repos && <CoteEtape etape={etape} difficulte={rando.difficulte} />}
              {t.heures > reglages.heuresParJour + 0.01 && <span className="trop">⚠ Plus de {reglages.heuresParJour} h de marche.</span>}
              {limite && (
                <span className={nuitTombee ? 'trop' : 'note'}>
                  {limite.deNuit ? '⚠ Le jour est trop court pour cette étape, pauses comprises.' : `${nuitTombee ? '⚠ Départ trop tardif : partez' : 'Partez'} avant ${formaterHeure(limite.limite, fuseau)} pour arriver de jour, pauses comprises.`}
                </span>
              )}
              {estBivouac({ id }) && <AvisBivouac rando={rando} d={a} reglages={reglages} bref />}
              {soleils[i] && <Soleil e={soleils[i]!} fuseau={fuseau} />}
              {prevision ? <LigneMeteo prevision={prevision} incertaine={rando.meteo !== undefined && peuSure(rando.meteo, date)} /> : rando.meteo && <span className="note">Pas de prévision pour ce jour (16 jours au plus).</span>}
              {!repos && <HeureParHeure rando={rando} reglages={reglages} date={date} de={etape.de} a={a} depart={heures(heure)} />}
              {nuit && <LigneNuit nuit={nuit} />}
            </li>
          );
        })}
      </ol>
      {etapes.some(estBivouac) && <p className="note">⛺ {REGLE_FRANCE} Une seule nuit, du soir au matin, sans feu ni trace.</p>}
      {decale && <p className="note">🕗 Heures données à l’heure du parcours, pas à celle de ce téléphone.</p>}
      {rando.meteo && vieille(rando.meteo) && <p className="alerte">⚠ Prévision vieille de {vieille(rando.meteo)} : actualisez les données avant de partir.</p>}
      {rando.meteo && (
        <p className="note">
          Prévision relevée le {formaterInstant(rando.meteo.releveLe)}, températures au point le plus haut de l’étape ; vent, pluie et orage : le pire de l’étape.{' '}
          <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo.com</a> (CC BY 4.0).
          {ignPossible(rando.ligne[0]!) && <>{' '}Avant de partir, lisez aussi la <a href="https://vigilance.meteofrance.fr/" target="_blank" rel="noopener noreferrer">vigilance de Météo-France</a>.</>}
        </p>
      )}
    </>
  );
}

// La liste ne change pas à chaque relevé GPS : inutile de la recalculer.
export default memo(Etapes);
