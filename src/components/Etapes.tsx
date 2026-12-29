// Les journées de marche, avec la nuit et la météo prévue de chacune.
import { memo, useMemo } from 'react';
import { ajouterJours, aujourdHui, formaterInstant, formaterJour } from '../lib/dates';
import { ensoleillement } from '../lib/ensoleillement';
import { longueur, positionA } from '../lib/geo';
import type { Relief } from '../lib/relief';
import { meteoEtape } from '../lib/meteo';
import { departLimite, formaterDistance, formaterDuree, formaterHeure, tempsRestant } from '../lib/temps';
import type { Randonnee, Reglages } from '../types';
import LigneMeteo from './LigneMeteo';
import Soleil from './Soleil';

function Etapes({ rando, reglages, relief }: { rando: Randonnee; reglages: Reglages; relief: Relief | null }) {
  const total = longueur(rando.ligne);
  const nuits = rando.pois.filter((p) => rando.nuits.includes(p.id) && p.d > 100 && p.d < total - 100);
  const bornes = [{ id: 'depart', nom: 'Départ', d: 0 }, ...nuits, { id: 'arrivee', nom: 'Arrivée', d: total }];
  const depart = rando.depart ?? aujourdHui();
  const heure = rando.heureDepart ?? '08:00';
  const soleils = useMemo(
    () => bornes.slice(1).map((fin, i) => relief && ensoleillement(relief, rando.ligne, rando.profil, bornes[i]!.d, fin.d, new Date(`${ajouterJours(depart, i)}T${heure}:00`), reglages)),
    // Les bornes ne dépendent que des nuits et des refuges.
    [relief, rando.ligne, rando.profil, rando.pois, rando.nuits, depart, heure, reglages],
  );

  return (
    <>
      <ol className="etapes">
        {bornes.slice(1).map((fin, i) => {
          const de = bornes[i]!.d;
          const t = tempsRestant(rando.profil, de, fin.d, reglages);
          const date = ajouterJours(depart, i);
          const limite = departLimite(positionA(rando.ligne, fin.d), date, t.heures);
          const prevision = meteoEtape(rando.meteo, date, de, fin.d);
          return (
            <li key={fin.id}>
              <strong>{formaterJour(date)} · {fin.id === 'arrivee' ? 'Arrivée' : `nuit : ${fin.nom}`}</strong>
              <span>{formaterDistance(t.metres)} · + {t.plus} m · − {t.moins} m · environ {formaterDuree(t.heures)}</span>
              {t.heures > reglages.heuresParJour + 0.01 && <span className="trop">⚠ Plus de {reglages.heuresParJour} h de marche.</span>}
              {limite && (
                <span className={limite.deNuit ? 'trop' : 'note'}>
                  {limite.deNuit ? '⚠ Le jour est trop court pour cette étape, pauses comprises.' : `Partez avant ${formaterHeure(limite.limite)} pour arriver de jour, pauses comprises.`}
                </span>
              )}
              {soleils[i] && <Soleil e={soleils[i]!} />}
              {prevision ? <LigneMeteo prevision={prevision} /> : rando.meteo && <span className="note">Pas de prévision pour ce jour (16 jours au plus).</span>}
            </li>
          );
        })}
      </ol>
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
