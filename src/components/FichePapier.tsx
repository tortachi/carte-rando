// Fiche d'une page à imprimer : l'essentiel de la rando si le téléphone tombe en panne.
import { memo } from 'react';
import { createPortal } from 'react-dom';
import { formaterInstant, formaterJour } from '../lib/dates';
import { avisBivouac, TITRES_AVIS } from '../lib/bivouac';
import { estBivouac, etapesDe } from '../lib/etapes';
import { nomRoute, pointsEau } from '../lib/lieux';
import { aSurveiller, decrireTemps } from '../lib/meteo';
import { coordonnees } from '../lib/secours';
import { encoreLa } from '../lib/signalements';
import { telephonesDe } from '../lib/sources/overpass';
import { fuseauDe, sms114Possible } from '../lib/territoires';
import { departLimite, formaterDistance, formaterDuree, formaterHeure } from '../lib/temps';
import type { Randonnee, Reglages } from '../types';
import { positionA } from '../lib/geo';
import Profil from './Profil';

const km = (d: number) => (d / 1000).toFixed(1).replace('.', ',');
const MAX_LIGNES = 14;

function FichePapier({ rando, reglages }: { rando: Randonnee; reglages: Reglages }) {
  const etapes = etapesDe(rando, reglages);
  // Tous les refuges de nuit d'abord : si la liste est longue, ce ne sont pas eux qu'on perd.
  const refuges = rando.pois
    .filter((p) => p.type === 'refuge')
    .sort((a, b) => Number(rando.nuits.includes(b.id)) - Number(rando.nuits.includes(a.id)))
    .slice(0, MAX_LIGNES)
    .sort((a, b) => a.d - b.d);
  const eaux = pointsEau(rando.pois, rando.lieux);
  const magasins = encoreLa(rando.commerces, rando.signalements).filter((c) => c.type !== 'repas');
  const gares = [...(rando.gares ?? []), ...(rando.arrets ?? []).filter((a) => a.type !== 'car')].slice(0, MAX_LIGNES);
  const sorties = (rando.sorties ?? []).slice(0, MAX_LIGNES * 2);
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
                <td>{j ? <>{decrireTemps(j.code)} {Math.round(j.tmin ?? 0)} à {Math.round(j.tmax ?? 0)} °C{aSurveiller(j).length > 0 && ` (${aSurveiller(j).join(', ')})`}</> : '–'}</td>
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
                {rando.nuits.includes(r.id) && '🌙 '}<strong>km {km(r.d)} {r.nom}</strong> {r.detail}{estBivouac(r) && ` · ${TITRES_AVIS[avisBivouac(rando, r.d, reglages).etat]}`}
                {telephonesDe(r).length ? <strong> ☎ {telephonesDe(r).join(', ')}</strong> : ''}
              </li>
            ))}
          </ul>
        </>
      )}
      {eaux.length > 0 && <><h2>Eau (débit non garanti ; ✓ : dite potable dans OpenStreetMap)</h2><p>{eaux.slice(0, 30).map((e) => `km ${km(e.d)} ${e.nom}${e.potable ? ' ✓' : ''}${e.ecart > 50 ? ` (à ${Math.round(e.ecart)} m)` : ''}`).join(' · ')}</p></>}
      {gares.length > 0 && <><h2>Gares et cars (horaires à vérifier)</h2><p>{gares.map((g) => `km ${km(g.d)} ${g.nom}${g.depart ? ' (départ)' : g.arrivee ? ' (arrivée)' : ` à ${formaterDistance(g.ecart)}`}`).join(' · ')}</p></>}
      {magasins.length > 0 && <><h2>Magasins (horaires à vérifier)</h2><p>{magasins.slice(0, 20).map((c) => `km ${km(c.d)} ${c.nom}${c.nom.toLowerCase() === c.nature ? '' : ` (${c.nature})`}${c.tel ? ` ☎ ${c.tel}` : ''}`).join(' · ')}</p></>}
      {sorties.length > 0 && (
        <>
          <h2>Quitter le parcours vers une route</h2>
          <p>{sorties.map((s) => `km ${km(s.d)} ${nomRoute(s)}${s.metres ? ` (${formaterDistance(s.metres)}, + ${s.plus} m)` : ''}`).join(' · ')}</p>
        </>
      )}
      <p className="pied">
        Temps sans les pauses, à {String(reglages.vitesseKmh).replace('.', ',')} km/h et {reglages.monteeMh} m de montée par heure, descentes raides comptées ; « partir avant » compte 15 min de pause par heure.
        {rando.meteo && ` Météo du ${formaterInstant(rando.meteo.releveLe)} (Open-Meteo).`} Sources : IGN, refuges.info, OpenStreetMap. Ne remplace pas une carte papier.
      </p>
    </article>,
    document.body,
  );
}

export default memo(FichePapier);
