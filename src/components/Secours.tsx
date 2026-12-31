// Panneau de secours : position à transmettre, numéros d'urgence et abri le plus proche. Marche sans réseau de données.
import { noterDans } from '../lib/erreurs';
import { useEffect, useState } from 'react';
import type { Suivi } from '../hooks/useSuivi';
import { echappatoires, nomRoute } from '../lib/lieux';
import { formaterInstant } from '../lib/dates';
import { dernierPoint, type PointJournal } from '../lib/db';
import { coordonnees, lienSms, localiser, messageSecours, replis } from '../lib/secours';
import { direDetour, formaterDistance, formaterDuree } from '../lib/temps';
import { enGrandeBretagne, sms114Possible } from '../lib/territoires';
import type { Randonnee, Reglages } from '../types';
import OuCapter from './OuCapter';
import SecoursPlus from './SecoursPlus';

interface Props {
  rando: Randonnee;
  suivi: Suivi;
  total: number;
  reglages: Reglages;
}

/** « 40 min », « 3 h » : l'âge d'une position se lit plus vite que son heure. */
const age = (date: number): string => {
  const minutes = Math.max(0, Math.round((Date.now() - date) / 60_000));
  return minutes < 90 ? `${minutes} min` : `${Math.round(minutes / 60)} h`;
};

export default function Secours({ rando, suivi, total, reglages }: Props) {
  const [copie, setCopie] = useState('');
  const [dernier, setDernier] = useState<PointJournal>();
  useEffect(() => {
    let abandonne = false;
    setDernier(undefined);
    void dernierPoint(rando.id).then((p) => !abandonne && setDernier(p)).catch(noterDans('dernière position'));
    return () => {
      abandonne = true;
    };
  }, [rando.id, suivi.actif]);

  const { releve, d, touche } = suivi;
  const lieu = localiser(rando, { releve, d, touche }, dernier);
  const ici = lieu.d;
  const abris = ici === undefined ? [] : replis(rando.pois, rando.profil, ici, total, reglages);
  const sorties = ici === undefined ? [] : echappatoires(rando.sorties ?? [], rando.profil, ici, reglages);
  const enFrance = sms114Possible(lieu.position);
  const message = messageSecours(lieu, rando.nom);
  const pourUnProche = messageSecours(lieu, rando.nom, true);

  async function copier() {
    try {
      await navigator.clipboard.writeText(pourUnProche);
      setCopie('Copié.');
    } catch {
      setCopie('Copie impossible : notez les chiffres ci-dessus.');
    }
  }

  return (
    <details className="secours">
      <summary>🆘 Secours et repli</summary>
      <a className="btn urgence large" href="tel:112">Appeler le 112</a>
      {lieu.origine === 'inconnue' ? (
        <p className="coordonnees">Position inconnue</p>
      ) : (
        <p className="coordonnees">{coordonnees(lieu.position)}</p>
      )}
      <p className={lieu.origine === 'gps' ? undefined : 'alerte'}>
        {lieu.origine === 'gps' && `Latitude, longitude · GPS à ${Math.round(lieu.precision!)} m près, ${formaterInstant(lieu.date!)}`}
        {lieu.origine === 'ancienne' && `⚠ Dernière position GPS, il y a ${age(lieu.date!)} (${formaterInstant(lieu.date!)}, à ${Math.round(lieu.precision!)} m près). Avez-vous marché depuis ?`}
        {lieu.origine === 'indiquee' && `⚠ Position que vous avez indiquée sur la carte, sans GPS, il y a ${age(lieu.date!)}. Avez-vous marché depuis ?`}
        {lieu.origine === 'avancement' && '⚠ Position incertaine : déduite de votre avancement enregistré, sans GPS.'}
        {lieu.origine === 'inconnue' && '⚠ Cherchez votre position GPS à ciel ouvert, ou touchez la carte là où vous êtes. Seul le départ du parcours est connu.'}
        {lieu.altitude !== null && ` · environ ${Math.round(lieu.altitude)} m d’altitude`}
      </p>
      {!suivi.actif && <button type="button" className="btn main" onClick={suivi.demarrer}>Trouver ma position GPS</button>}
      <div className="ligne">
        {enFrance && <a className="btn" href={lienSms('114', message)}>SMS au 114 (France)</a>}
        <a className="btn" href={lienSms('', pourUnProche)}>SMS à un proche</a>
        <button type="button" className="btn" onClick={() => void copier()}>Copier</button>
      </div>
      <p role="status">{copie}</p>
      <p className="note">
        Le 112 peut passer par un autre opérateur que le vôtre.{enFrance && ' Le 114 est le numéro d’urgence par SMS, en France, pour les personnes sourdes, malentendantes ou qui ne peuvent pas parler.'}
      </p>
      {enGrandeBretagne(lieu.position) && (
        <p className="note">En Grande-Bretagne, au 112 ou au 999, demandez « Police », puis « Mountain Rescue ». Le 999 par SMS ne marche qu’après inscription : envoyez « register » au 999 avant de partir.</p>
      )}
      {ici !== undefined && <OuCapter rando={rando} d={ici} reglages={reglages} />}
      <SecoursPlus position={lieu.origine === 'inconnue' ? null : lieu.position} />
      <h4>Que dire</h4>
      <p>Où vous êtes, ce qui s’est passé et quand, combien de blessés et leur état, la météo sur place, votre numéro. Ne raccrochez pas le premier, puis gardez la ligne libre.</p>
      <h4>Se signaler</h4>
      <p>Hélicoptère : debout, immobile, les deux bras levés en Y = « oui, j’ai besoin d’aide » ; un bras levé, l’autre baissé = « non ». Sans réseau : 6 coups de sifflet ou de lampe par minute, une minute de pause, puis recommencez.</p>
      <h4>Se replier, le plus rapide d’abord</h4>
      {ici === undefined && <p className="note">Il faut d’abord savoir où vous êtes.</p>}
      {lieu.ecart > 300 && <p className="alerte">Vous êtes à {formaterDistance(lieu.ecart)} du tracé : ces temps partent du point du tracé le plus proche, pas d’ici.</p>}
      <ol className="replis">
        {abris.map((r) => (
          <li key={r.sens}>
            <strong>{r.sens === 'avant' ? 'Continuer' : 'Faire demi-tour'} : {r.nom}</strong>
            <span>{formaterDuree(r.heures)} · {formaterDistance(r.metres)}{r.reliefConnu && ` · + ${r.plus} m · − ${r.moins} m`}</span>
            {r.poi && direDetour(r.poi.ecart) && <span className="note">{direDetour(r.poi.ecart)}</span>}
            {r.poi && <span className="note">{r.poi.detail}</span>}
          </li>
        ))}
      </ol>
      {ici !== undefined && <p className="note">Par le tracé seulement, ouverture non garantie.</p>}
      {ici !== undefined && sorties.length === 0 && <p className="note">{rando.sorties ? 'Aucun sentier connu vers une route près du parcours.' : 'Sentiers vers les routes proches pas encore lus : touchez « Actualiser les données » dans « Préparer », avec du réseau. En France seulement.'}</p>}
      {sorties.length > 0 && (
        <>
          <h4>Quitter le parcours vers une route</h4>
          <ol className="replis">
            {sorties.map(({ sortie: s, surTrace, heures }) => (
              <li key={s.id}>
                <strong>{nomRoute(s)} : {formaterDuree(heures)}</strong>
                <span>
                  {Math.abs(surTrace) < 50 ? 'Quitter le tracé ici' : `${surTrace > 0 ? 'Avancer' : 'Reculer'} de ${formaterDistance(Math.abs(surTrace))}`}
                  {s.metres > 0 ? `, puis ${formaterDistance(s.metres)} par les sentiers (+ ${s.plus} m · − ${s.moins} m)` : ', la route est au bord du tracé'}
                </span>
              </li>
            ))}
          </ol>
          <p className="note">En pointillés violets sur la carte. Calcul sur les sentiers de l’IGN : l’état du terrain, la neige et les fermetures ne sont pas connus.</p>
        </>
      )}
    </details>
  );
}
