// Signaler une erreur sur un commerce, même sans réseau.
import Icone from './Icone';
import { useState } from 'react';
import { aujourdHui } from '../lib/dates';
import { MOTIFS, pageNote, signaler, texteNote } from '../lib/signalements';
import type { Commerce, Motif, Signalement } from '../types';

export function Signaler({ c, deja, surSignaler }: { c: Commerce; deja: Signalement | undefined; surSignaler: (s: Signalement) => void }) {
  const [motif, setMotif] = useState<Motif>(deja?.motif ?? 'ferme');
  const [texte, setTexte] = useState(deja?.texte ?? '');
  const [ouvert, setOuvert] = useState(false);
  return (
    <details className="fiche" open={ouvert} onToggle={(e) => setOuvert(e.currentTarget.open)}>
      <summary>{deja ? `⚠ Signalé : ${MOTIFS[deja.motif].toLowerCase()}` : 'Signaler une erreur'}</summary>
      <form className="ligne" onSubmit={(e) => { e.preventDefault(); surSignaler(signaler(c, motif, texte, aujourdHui())); setOuvert(false); }}>
        <label>Ce qui ne va pas
          <select value={motif} onChange={(e) => setMotif(e.target.value as Motif)}>
            {(Object.keys(MOTIFS) as Motif[]).map((m) => <option key={m} value={m}>{MOTIFS[m]}</option>)}
          </select>
        </label>
        <label>Précisions<input type="text" maxLength={500} value={texte} placeholder={motif === 'horaires' ? 'Ouvert du mardi au samedi, 8 h-12 h' : ''} onChange={(e) => setTexte(e.target.value)} /></label>
        <button className="btn main">Garder</button>
      </form>
      <p className="note">Gardé sur ce téléphone. Rien n’est envoyé sans vous.</p>
    </details>
  );
}

/** Dans « Préparer » : ce qui attend d'être partagé avec la communauté. */
export function AEnvoyer({ signalements, surChange }: { signalements: Signalement[]; surChange: (l: Signalement[]) => void }) {
  const [etat, setEtat] = useState('');
  const attente = signalements.filter((s) => !s.envoye);
  if (!attente.length) return null;
  const copier = (s: Signalement) =>
    navigator.clipboard.writeText(texteNote(s)).then(() => setEtat('Texte copié : collez-le sur la page d’OpenStreetMap.'), () => setEtat('Copie impossible : recopiez le texte ci-dessus.'));
  return (
    <details className="fiche" open>
      <summary><Icone nom="partage" /><span>À partager avec OpenStreetMap ({attente.length})</span></summary>
      <ul className="liste">
        {attente.map((s) => (
          <li key={s.commerce}>
            <p className="apercu-note">{texteNote(s)}</p>
            <div className="ligne">
              <a className="btn main" href={pageNote(s)} target="_blank" rel="noopener noreferrer" onClick={() => void copier(s)}>Copier et ouvrir la page</a>
              <button type="button" className="btn" onClick={() => surChange(signalements.map((x) => (x === s ? { ...s, envoye: true } : x)))}>C’est envoyé</button>
              <button type="button" className="btn" onClick={() => surChange(signalements.filter((x) => x !== s))}>Effacer</button>
            </div>
          </li>
        ))}
      </ul>
      {etat && <p role="status">{etat}</p>}
      <p className="note">Le message est public et reste en ligne : n’y mettez rien de personnel. Un compte OpenStreetMap, gratuit, peut être demandé. Un bénévole le lira et corrigera la carte.</p>
    </details>
  );
}
