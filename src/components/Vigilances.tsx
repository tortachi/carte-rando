// Points de vigilance du chemin, et contournement d'un passage délicat ou fermé.
import { useEffect, useMemo, useRef, useState } from 'react';
import { versTrace } from '../lib/dessin';
import { nomDelicat, serieux } from '../lib/difficulte';
import { noter } from '../lib/erreurs';
import type { Etape } from '../lib/etapes';
import { longueur, projeter } from '../lib/geo';
import { appliquerDetour, chercherDetour, type Detour } from '../lib/sources/contourner';
import { formaterDistance, formaterDuree } from '../lib/temps';
import { loinDeFrance } from '../lib/territoires';
import { vigilances } from '../lib/vigilance';
import type { Randonnee, Reglages, Trace } from '../types';
import type { Poser } from './Reperes';

const km = (m: number) => (m / 1000).toFixed(1).replace('.', ',');
const signe = (n: number, texte: string) => `${n < 0 ? '−' : '+'} ${texte}`;

export default function Vigilances({ rando, etapes, reglages, surPoser, surVariante }: { rando: Randonnee; etapes: Etape[]; reglages: Reglages; surPoser: Poser; surVariante: (t: Trace) => void }) {
  const liste = useMemo(() => vigilances(rando, etapes, reglages), [rando, etapes, reglages]);
  return (
    <>
      {liste.map((v) => (
        <details key={v.id} className="fiche">
          <summary>⚠ {v.titre} ({v.lignes.length})</summary>
          <ul className="liste">{v.lignes.map((l) => <li key={l}>{l}</li>)}</ul>
          <p className="note">{v.conseil}</p>
        </details>
      ))}
      {!loinDeFrance(rando.ligne) && <Contourner rando={rando} reglages={reglages} surPoser={surPoser} surVariante={surVariante} />}
      <p className="note">Sentiers fermés : aucune liste nationale n’existe. Un arrêté récent, une coupe de bois ou un éboulement peuvent manquer ici : demandez à la mairie ou à l’office de tourisme.</p>
    </>
  );
}

interface Passage { nom: string; de: number; a: number }

function Contourner({ rando, reglages, surPoser, surVariante }: { rando: Randonnee; reglages: Reglages; surPoser: Poser; surVariante: (t: Trace) => void }) {
  const [passage, setPassage] = useState<Passage | null>(null);
  const [detour, setDetour] = useState<Detour | null>(null);
  const [etat, setEtat] = useState('');
  const [occupe, setOccupe] = useState(false);
  const [attente, setAttente] = useState(false);
  const arreter = useRef(surPoser);
  arreter.current = surPoser;
  const present = useRef(true);
  useEffect(() => {
    present.current = true;
    return () => {
      present.current = false;
      arreter.current(null);
    };
  }, []);
  const passages: Passage[] = [
    ...(rando.difficulte?.passages ?? []).filter(serieux).map((p) => ({ nom: nomDelicat(p), de: p.de, a: p.a })),
    ...(rando.voirie?.prives ?? []).map((p) => ({ nom: 'Accès réservé', ...p })),
  ].sort((x, y) => x.de - y.de);

  async function chercher(p: Passage) {
    setPassage(p);
    setDetour(null);
    setOccupe(true);
    setEtat('Recherche d’un autre chemin…');
    try {
      const d = await chercherDetour(rando.ligne, rando.profil, { de: p.de, a: p.a, mode: 'eviter' }, reglages);
      if (!present.current) return;
      setDetour(d);
      setEtat(d ? '' : 'Aucun autre chemin connu de l’IGN autour de ce passage.');
    } catch (e) {
      noter('contourner', e);
      if (present.current) setEtat(navigator.onLine ? 'L’IGN n’a pas répondu. Réessayez.' : 'Pas de réseau : la recherche a besoin d’une connexion.');
    } finally {
      if (present.current) setOccupe(false);
    }
  }
  const attendre = (oui: boolean) => {
    setAttente(oui);
    setEtat('');
    surPoser(oui ? (position) => {
      setAttente(false);
      const { d, ecart } = projeter(rando.ligne, position);
      if (ecart > 500) return setEtat('Trop loin du parcours : touchez le tracé lui-même.');
      const total = longueur(rando.ligne);
      void chercher({ nom: 'Endroit touché', de: Math.max(0, d - 50), a: Math.min(total, d + 50) });
    } : null);
  };

  return (
    <details className="fiche">
      <summary>Contourner un passage{passages.length ? ` (${passages.length} délicat${passages.length > 1 ? 's' : ''} ou fermé${passages.length > 1 ? 's' : ''})` : ' fermé'}</summary>
      <ul className="liste">
        {passages.map((p) => (
          <li key={`${p.nom}${p.de}`} className="ligne">
            <span>{p.nom}<small>km {km(p.de)}{p.a - p.de > 50 && ` à ${km(p.a)}`}</small></span>
            <button type="button" className="btn" disabled={occupe} aria-label={`Contourner : ${p.nom}, km ${km(p.de)}`} onClick={() => void chercher(p)}>Contourner</button>
          </li>
        ))}
      </ul>
      <button type="button" className="btn" aria-pressed={attente} disabled={occupe} onClick={() => attendre(!attente)}>{attente ? 'Touchez le tronçon sur la carte… Annuler' : 'Un tronçon est fermé : le toucher sur la carte'}</button>
      {etat && <p role="status">{etat}</p>}
      {detour && passage && (
        <div role="status">
          <p>
            <strong>{passage.nom}, km {km(passage.de)}</strong> : quitter le parcours au km {km(detour.de)}, le rejoindre au km {km(detour.a)}.{' '}
            {signe(detour.metres - detour.avant.metres, formaterDistance(Math.abs(detour.metres - detour.avant.metres)))}, {signe(detour.plus - detour.avant.plus, `${Math.abs(detour.plus - detour.avant.plus)} m`)} de montée, {signe(detour.heures - detour.avant.heures, formaterDuree(Math.abs(detour.heures - detour.avant.heures)))}.
          </p>
          <button type="button" className="btn main" onClick={() => surVariante(versTrace(`${rando.nom.replace(/ \([\d\s,.]+ k?m\)$/, '')} (contournement)`, appliquerDetour(rando.ligne, detour)))}>Voir sur la carte et en faire une rando</button>
          <p className="note">D’après les sentiers de l’IGN : leur difficulté et leur état ne sont pas connus. Votre rando actuelle est gardée ; les nuits sont à rechoisir dans la nouvelle.</p>
        </div>
      )}
    </details>
  );
}
