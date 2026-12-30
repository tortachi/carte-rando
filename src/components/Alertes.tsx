// Alertes du jour : vigilance météo, risque d'avalanche, massifs fermés pour risque d'incendie.
import { memo } from 'react';
import type { EtatBulletins } from '../hooks/useBulletins';
import {
  COULEURS, direAlertes, direRisque, direSuite, fenetre, PHENOMENES, prefecturesFeux, risqueDuJour, saisonFeux, saisonNeige, siteAvalanche, SITE_VIGILANCE, tropTot, vigilanceEntre, vigilanceVieille,
} from '../lib/bulletins';
import { aujourdHui, formaterInstant } from '../lib/dates';
import { longueurPentes } from '../lib/pentes';
import { formaterDistance } from '../lib/temps';
import type { Randonnee } from '../types';

interface Props {
  rando: Randonnee;
  alertes: EtatBulletins;
  /** Dernier jour de marche. */
  dernier: string;
  maintenant: number;
}

/** Une ligne pour l'en-tête, partie fermée. */
export function resumerAlertes({ rando, alertes: { bulletins, territoires }, dernier, maintenant }: Props): string {
  const quand = fenetre(rando.depart, dernier, maintenant);
  if (!quand) return 'rando passée';
  if (tropTot(quand.de, maintenant)) return 'à lire la veille du départ';
  const vues = territoires && vigilanceEntre(bulletins, territoires.departements, quand.de, quand.a);
  const pires = vues?.flatMap((v) => v.alertes).sort((a, b) => b.couleur - a.couleur) ?? [];
  const risque = Math.max(0, ...(territoires?.massifs ?? []).map((m) => risqueDuJour(bulletins, m.id, maintenant)?.risque ?? 0));
  return [
    !vues ? 'vigilance pas encore lue' : pires[0] ? `${COULEURS[pires[0].couleur]!.signe} ${PHENOMENES[pires[0].phenomene] ?? 'alerte'}${pires.length > 1 ? '…' : ''}` : 'aucune vigilance météo',
    risque > 0 && `avalanche ${risque} sur 5`,
  ].filter(Boolean).join(' · ');
}

function Alertes({ rando, alertes: { bulletins, territoires, etat, lire }, dernier, maintenant }: Props) {
  const jour = aujourdHui(new Date(maintenant));
  const premier = rando.depart && rando.depart > jour ? rando.depart : jour;
  const quand = fenetre(rando.depart, dernier, maintenant);
  const attendre = quand !== null && tropTot(quand.de, maintenant);
  const departements = territoires?.departements ?? [];
  const massifs = saisonNeige(premier) || saisonNeige(dernier) ? territoires?.massifs ?? [] : [];
  // Une rando lointaine ou passée : on montre quand même la situation d'aujourd'hui.
  const vues = vigilanceEntre(bulletins, departements, attendre || !quand ? maintenant : quand.de, attendre || !quand ? maintenant + 2 * 86_400_000 : quand.a);
  const feux = saisonFeux(premier) || saisonFeux(dernier) ? prefecturesFeux(departements) : [];
  const raide = rando.pentes ? longueurPentes(rando.pentes, 'sur') + longueurPentes(rando.pentes, 'dessous') : 0;
  return (
    <>
      {etat === 'lecture' && <p className="note" role="status">Lecture des alertes…</p>}
      {etat === 'echec' && <p role="status">⚠ Alertes non lues. {bulletins && 'Voici les dernières connues. '}<button type="button" className="btn" onClick={() => void lire()}>Réessayer</button></p>}
      {attendre && <p>Votre départ est trop loin pour ces bulletins : rouvrez cette page la veille. Ci-dessous, la situation d’aujourd’hui.</p>}
      <h4>Vigilance météo</h4>
      {territoires && !departements.length ? <p>Parcours hors de France métropolitaine : consultez le service météo du pays.</p> : (
        <>
          {!vues ? <p>⚠ Pas de carte valable sur ce téléphone.</p> : (
            <>
              {vigilanceVieille(bulletins, maintenant) && <p>⚠ Carte ancienne : elle a pu changer depuis.</p>}
              {vues.length ? <ul className="liste">{vues.map((v) => <li key={v.departement}>{direAlertes(v)}</li>)}</ul> : <p>Aucune alerte pour {departements.map((d) => d.nom).join(', ')}.</p>}
            </>
          )}
          <p className="note">{bulletins?.vigilance && `Carte du ${formaterInstant(bulletins.vigilance.emis)}. `}Elle couvre aujourd’hui et demain, par département : un orage de montagne peut éclater sans vigilance. <a href={SITE_VIGILANCE} target="_blank" rel="noopener noreferrer">Vigilance en direct</a></p>
        </>
      )}
      {massifs.length > 0 && (
        <>
          <h4>Risque d’avalanche</h4>
          <ul className="liste">
            {massifs.map((m) => {
              const r = risqueDuJour(bulletins, m.id, maintenant);
              return (
                <li key={m.id}>
                  <strong>{m.nom}</strong> : {r ? direRisque(r) : 'pas de bulletin valable ici'}.
                  {r?.bulletin && <small>{r.bulletin.resume} {direSuite(r.bulletin)} Émis le {formaterInstant(r.emis)}, valable jusqu’au {formaterInstant(r.bulletin.fin)}.</small>}
                  <small><a href={siteAvalanche(m.chaine)} target="_blank" rel="noopener noreferrer">Bulletin du jour</a></small>
                </li>
              );
            })}
          </ul>
          <p className="note">{raide > 0 ? `Votre parcours passe ${formaterDistance(raide)} sur ou sous des pentes raides (voir « Pentes raides », dans « En chemin »). ` : ''}C’est au niveau 3, « marqué », que l’on compte le plus d’accidents mortels. Un chiffre ne suffit pas : lisez le bulletin entier, et renoncez dans le doute.</p>
        </>
      )}
      {feux.length > 0 && (
        <>
          <h4>Risque d’incendie</h4>
          <p>De juin à septembre, la préfecture peut interdire l’accès aux massifs du jour au lendemain. Il n’existe pas de liste nationale : regardez la carte du jour la veille au soir et le matin.</p>
          <ul className="liste">{feux.map((f) => <li key={f.url}><a href={f.url} target="_blank" rel="noopener noreferrer">Préfecture : {f.nom}</a></li>)}</ul>
          <p className="note">Ni feu, ni réchaud, ni cigarette en forêt ou à moins de 200 m. Fumée ou flamme : 112.</p>
        </>
      )}
      <p className="note">Source : Météo-France, Licence Ouverte. Relu avec réseau, gardé pour les coupures.</p>
    </>
  );
}

export default memo(Alertes);
