// Les journées de marche, avec la nuit et la météo prévue de chacune.
import { memo, useMemo } from 'react';
import { REGLE_FRANCE } from '../lib/bivouac';
import { formaterInstant, formaterJour, instantA } from '../lib/dates';
import { ensoleillement } from '../lib/ensoleillement';
import { estBivouac, etapesDe } from '../lib/etapes';
import { positionA } from '../lib/geo';
import type { Relief } from '../lib/relief';
import { fuseauDe } from '../lib/territoires';
import { departLimite, formaterDistance, formaterDuree, formaterHeure } from '../lib/temps';
import type { Randonnee, Reglages } from '../types';
import { AvisBivouac } from './Bivouac';
import LigneMeteo from './LigneMeteo';
import Soleil from './Soleil';

function Etapes({ rando, reglages, relief }: { rando: Randonnee; reglages: Reglages; relief: Relief | null }) {
  const etapes = useMemo(() => etapesDe(rando, reglages), [rando.ligne, rando.profil, rando.pois, rando.nuits, rando.depart, rando.meteo, reglages]);
  const heure = rando.heureDepart ?? '08:00';
  // L'heure du parcours, pas celle du téléphone : on prépare souvent La Réunion depuis la métropole.
  const fuseau = fuseauDe(rando.ligne[0]!);
  const decale = fuseau !== undefined && etapes[0] !== undefined && instantA(etapes[0].date, heure, fuseau).getTime() !== instantA(etapes[0].date, heure).getTime();
  const soleils = useMemo(
    () => etapes.map((e) => relief && ensoleillement(relief, rando.ligne, rando.profil, e.de, e.a, instantA(e.date, heure, fuseau), reglages)),
    [relief, etapes, heure],
  );

  return (
    <>
      <ol className="etapes">
        {etapes.map(({ id, nom, date, a, temps: t, prevision, repos }, i) => {
          const limite = !repos && departLimite(positionA(rando.ligne, a), date, t.heures);
          return (
            <li key={date}>
              <strong>{formaterJour(date)} · {id === 'arrivee' ? nom : `${repos ? 'repos, ' : ''}nuit : ${nom}`}</strong>
              {repos ? <span>Jour de repos sur place.</span> : <span>{formaterDistance(t.metres)} · + {t.plus} m · − {t.moins} m · environ {formaterDuree(t.heures)}</span>}
              {t.heures > reglages.heuresParJour + 0.01 && <span className="trop">⚠ Plus de {reglages.heuresParJour} h de marche.</span>}
              {limite && (
                <span className={limite.deNuit ? 'trop' : 'note'}>
                  {limite.deNuit ? '⚠ Le jour est trop court pour cette étape, pauses comprises.' : `Partez avant ${formaterHeure(limite.limite, fuseau)} pour arriver de jour, pauses comprises.`}
                </span>
              )}
              {estBivouac({ id }) && <AvisBivouac rando={rando} d={a} reglages={reglages} bref />}
              {soleils[i] && <Soleil e={soleils[i]!} fuseau={fuseau} />}
              {prevision ? <LigneMeteo prevision={prevision} /> : rando.meteo && <span className="note">Pas de prévision pour ce jour (16 jours au plus).</span>}
            </li>
          );
        })}
      </ol>
      {etapes.some(estBivouac) && <p className="note">⛺ {REGLE_FRANCE} Une seule nuit, du soir au matin, sans feu ni trace.</p>}
      {decale && <p className="note">🕗 Heures données à l’heure du parcours, pas à celle de ce téléphone.</p>}
      {rando.meteo && (
        <p className="note">
          Prévision relevée le {formaterInstant(rando.meteo.releveLe)}, au point le plus haut de l’étape.{' '}
          <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo.com</a> (CC BY 4.0).
        </p>
      )}
    </>
  );
}

// La liste ne change pas à chaque relevé GPS : inutile de la recalculer.
export default memo(Etapes);
