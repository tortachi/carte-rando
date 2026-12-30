// Fiche d'une page à imprimer : l'essentiel de la rando si le téléphone tombe en panne.
import { memo } from 'react';
import { createPortal } from 'react-dom';
import { formaterInstant, formaterJour } from '../lib/dates';
import { avisBivouac, TITRES_AVIS } from '../lib/bivouac';
import { estBivouac, etapesDe } from '../lib/etapes';
import { nomRoute, pointsEau } from '../lib/lieux';
import { aSurveiller, decrireTemps } from '../lib/meteo';
import { coordonnees } from '../lib/secours';
import { direConnu, nomDelicat } from '../lib/difficulte';
import { ETATS_RESERVATION, nuitees } from '../lib/reservations';
import { nomRepere, TYPES_REPERE } from '../lib/reperes';
import { encoreLa } from '../lib/signalements';
import { telephonesDe } from '../lib/sources/overpass';
import { fuseauDe, sms114Possible } from '../lib/territoires';
import { departLimite, formaterDistance, formaterDuree, formaterHeure } from '../lib/temps';
import type { Randonnee, Reglages } from '../types';
import { longueur, positionA } from '../lib/geo';
import Profil from './Profil';

const km = (d: number) => (d / 1000).toFixed(1).replace('.', ',');
const MAX_LIGNES = 14;
const MAX_EAUX = 30;
const MAX_MAGASINS = 20;
/** Une liste coupée sans le dire ferait croire qu'il n'y a plus rien après. */
const suite = (total: number, max: number) => (total > max ? ` · … et ${total - max} de plus dans l’appli` : '');

function FichePapier({ rando, reglages }: { rando: Randonnee; reglages: Reglages }) {
  const etapes = etapesDe(rando, reglages);
  // Tous les refuges de nuit d'abord : si la liste est longue, ce ne sont pas eux qu'on perd.
  const tousRefuges = rando.pois.filter((p) => p.type === 'refuge');
  const refuges = [...tousRefuges]
    .sort((a, b) => Number(rando.nuits.includes(b.id)) - Number(rando.nuits.includes(a.id)))
    .slice(0, MAX_LIGNES)
    .sort((a, b) => a.d - b.d);
  const eaux = pointsEau(rando.pois, rando.lieux);
  const magasins = encoreLa(rando.commerces, rando.signalements).filter((c) => c.type !== 'repas');
  const gares = [...(rando.gares ?? []), ...(rando.arrets ?? []).filter((a) => a.type !== 'car')];
  const sorties = rando.sorties ?? [];
  const delicats = rando.difficulte?.passages ?? [];
  const reserves = new Map(nuitees(rando, reglages).map((n) => [n.poi.id, n.reservation]));
  const direReserve = (id: string) => {
    const r = reserves.get(id);
    return r && r.etat !== 'inutile' ? ` · ${ETATS_RESERVATION[r.etat]}${r.note ? ` (${r.note})` : ''}` : '';
  };
  return createPortal(
    <article className="papier" aria-hidden="true">
      <h1>{rando.nom}</h1>
      <p>
        Départ {coordonnees(rando.ligne[0]!)} · arrivée {coordonnees(rando.ligne.at(-1)!)} (latitude, longitude)
        <br /><strong>Urgence : 112</strong>{sms114Possible(rando.ligne[0]!) && ' · SMS 114'}
      </p>
      <Profil profil={rando.profil} reperes={etapes.slice(0, -1).filter((e) => !e.repos).map((e) => e.a)} />
      <table>
        <thead><tr><th>Étape</th><th>Distance</th><th>Dénivelé</th><th>Marche</th><th>Partir avant</th><th>Météo prévue</th></tr></thead>
        <tbody>
          {etapes.map((e) => {
            const limite = !e.repos && departLimite(positionA(rando.ligne, e.a), e.date, e.temps.heures);
            const j = e.prevision?.jour;
            return (
              <tr key={e.date}>
                <td><strong>{formaterJour(e.date)}</strong><br />{e.repos ? 'Repos : ' : '→ '}{e.nom}</td>
                <td>{e.repos ? '–' : formaterDistance(e.temps.metres)}</td>
                <td>{e.repos ? '–' : <>+ {e.temps.plus} m<br />− {e.temps.moins} m</>}</td>
                <td>{e.repos ? '–' : formaterDuree(e.temps.heures)}</td>
                <td>{limite ? (limite.deNuit ? 'jour trop court' : formaterHeure(limite.limite, fuseauDe(rando.ligne[0]!))) : '–'}</td>
                <td>{j ? <>{decrireTemps(j.code)} {j.tmin !== null && j.tmax !== null && `${Math.round(j.tmin)} à ${Math.round(j.tmax)} °C`}{e.prevision?.incomplete && ' (incomplète)'}{aSurveiller(j).length > 0 && ` (${aSurveiller(j).join(', ')})`}</> : '–'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {refuges.length > 0 && (
        <>
          <h2>Refuges, gîtes et campings</h2>
          <ul className="deux">
            {refuges.map((r) => (
              <li key={r.id}>
                {rando.nuits.includes(r.id) && '🌙 '}<strong>km {km(r.d)} {r.nom}</strong> {r.detail}{estBivouac(r) && ` · ${TITRES_AVIS[avisBivouac(rando, r.d, reglages).etat]}`}{direReserve(r.id)}
                {telephonesDe(r).length ? <strong> ☎ {telephonesDe(r).join(', ')}</strong> : ''}
              </li>
            ))}
          </ul>
          {tousRefuges.length > MAX_LIGNES && <p>… et {tousRefuges.length - MAX_LIGNES} de plus dans l’appli</p>}
        </>
      )}
      {eaux.length > 0 && <><h2>Eau (débit non garanti ; ✓ : dite potable dans OpenStreetMap)</h2><p>{eaux.slice(0, MAX_EAUX).map((e) => `km ${km(e.d)} ${e.nom}${e.potable ? ' ✓' : ''}${e.ecart > 50 ? ` (à ${Math.round(e.ecart)} m)` : ''}`).join(' · ')}{suite(eaux.length, MAX_EAUX)}</p></>}
      {rando.difficulte && <><h2>Difficulté et passages délicats</h2><p>{delicats.slice(0, MAX_EAUX).map((p) => `km ${km(p.de)} ${nomDelicat(p)}${p.a - p.de > 100 ? ` (${formaterDistance(p.a - p.de)})` : ''}`).join(' · ')}{suite(delicats.length, MAX_EAUX)}{delicats.length > 0 && '. '}{direConnu(rando.difficulte, longueur(rando.ligne))}</p></>}
      {rando.reperes && rando.reperes.length > 0 && <><h2>Mes repères</h2><p>{rando.reperes.slice(0, MAX_EAUX).map((r) => `km ${km(r.d)} ${r.note ? `${TYPES_REPERE[r.type].nom} : ` : ''}${nomRepere(r)}${r.ecart > 50 ? ` (à ${formaterDistance(r.ecart)})` : ''}`).join(' · ')}{suite(rando.reperes.length, MAX_EAUX)}</p></>}
      {gares.length > 0 && <><h2>Gares et cars (horaires à vérifier)</h2><p>{gares.slice(0, MAX_LIGNES).map((g) => `km ${km(g.d)} ${g.nom}${g.depart ? ' (départ)' : g.arrivee ? ' (arrivée)' : ` à ${formaterDistance(g.ecart)}`}`).join(' · ')}{suite(gares.length, MAX_LIGNES)}</p></>}
      {magasins.length > 0 && <><h2>Magasins (horaires à vérifier)</h2><p>{magasins.slice(0, MAX_MAGASINS).map((c) => `km ${km(c.d)} ${c.nom}${c.nom.toLowerCase() === c.nature ? '' : ` (${c.nature})`}${c.tel ? ` ☎ ${c.tel}` : ''}`).join(' · ')}{suite(magasins.length, MAX_MAGASINS)}</p></>}
      {sorties.length > 0 && (
        <>
          <h2>Quitter le parcours vers une route</h2>
          <p>{sorties.slice(0, MAX_LIGNES * 2).map((s) => `km ${km(s.d)} ${nomRoute(s)}${s.metres ? ` (${formaterDistance(s.metres)}, + ${s.plus} m)` : ''}`).join(' · ')}{suite(sorties.length, MAX_LIGNES * 2)}</p>
        </>
      )}
      <p className="pied">
        Temps sans les pauses, à {String(reglages.vitesseKmh).replace('.', ',')} km/h et {reglages.monteeMh} m de montée par heure, descentes raides et détours jusqu’aux hébergements comptés ; « partir avant » compte 15 min de pause par heure.
        {rando.meteo && ` Météo du ${formaterInstant(rando.meteo.releveLe)} (Open-Meteo).`} Sources : IGN, refuges.info, OpenStreetMap. Ne remplace pas une carte papier.
      </p>
    </article>,
    document.body,
  );
}

export default memo(FichePapier);
