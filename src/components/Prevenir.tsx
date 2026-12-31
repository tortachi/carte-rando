// Prévenir un proche : le message de départ, puis le rappel tant qu'il attend des nouvelles.
import { useMemo, useState } from 'react';
import { noter } from '../lib/erreurs';
import { ecrireLien } from '../lib/lien';
import { direInstant, MARGE_H, messageDepart, messageRetard, messageRetour, pourChamp, prevoirRetour, rappel } from '../lib/prevenir';
import { lienSms } from '../lib/secours';
import type { Randonnee, Reglages } from '../types';

interface Props {
  rando: Randonnee;
  reglages: Reglages;
  surModifier: (c: Partial<Randonnee>) => void;
}

export default function Prevenir({ rando, reglages, surModifier }: Props) {
  const prevu = prevoirRetour(rando, reglages);
  const [choisie, setChoisie] = useState<Date | null>(null);
  const [avecLien, setAvecLien] = useState(false);
  const [etat, setEtat] = useState('');
  const alerte = choisie ?? prevu.alerte;
  // Long à écrire pour un grand parcours : refait seulement quand la rando change.
  const lien = useMemo(() => ecrireLien(rando, location.href.split(/[?#]/)[0]!), [rando]);
  const message = messageDepart(rando, reglages, alerte, avecLien ? lien : null);
  const passe = alerte.getTime() < Date.now();
  const tropTot = !passe && alerte <= prevu.retour;
  const garder = () => surModifier({ prevenu: alerte.getTime() });

  async function envoyer(partager: boolean) {
    try {
      if (partager) await navigator.share({ text: message });
      else await navigator.clipboard.writeText(message);
      setEtat(partager ? '' : '✓ Message copié : collez-le à votre proche.');
      garder();
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return; // feuille de partage refermée
      noter('prévenir un proche', e);
      setEtat('Le message n’a pas pu partir. Essayez « SMS ».');
    }
  }

  return (
    <>
      {!rando.depart && <p className="alerte">Aucun jour de départ choisi : le message dit aujourd’hui.</p>}
      <p>Retour prévu {direInstant(prevu.retour)}, pauses comprises.</p>
      <label className="bloc">S’inquiéter à partir du
        <input type="datetime-local" value={pourChamp(alerte)} onChange={(e) => {
          const d = new Date(e.target.value);
          if (!Number.isNaN(d.getTime())) setChoisie(d);
        }} />
      </label>
      {passe && <p className="alerte">Cette heure est déjà passée : vérifiez le jour de départ.</p>}
      {tropTot && <p className="alerte">C’est avant votre retour prévu : les secours seraient appelés pour rien.</p>}
      {lien && <label className="coche"><input type="checkbox" checked={avecLien} onChange={(e) => setAvecLien(e.target.checked)} /> Joindre le parcours (lien long, à éviter par SMS)</label>}
      <pre className="message" aria-label="Message">{message}</pre>
      <div className="ligne">
        <a className="btn main" href={lienSms('', message)} onClick={garder}>SMS</a>
        {'share' in navigator && <button type="button" className="btn" onClick={() => void envoyer(true)}>Autre appli</button>}
        <button type="button" className="btn" onClick={() => void envoyer(false)}>Copier</button>
      </div>
      {etat && <p role="status">{etat}</p>}
      <p className="note">Retour prévu plus {MARGE_H} h par défaut. L’appli n’envoie rien seule et n’alerte personne : c’est votre proche qui surveille l’heure. Prévenez-le dès que vous êtes en bas.</p>
    </>
  );
}

/** En marche : ce que l'on a promis, et de quoi rassurer. */
export function RappelProche({ rando, surModifier }: Pick<Props, 'rando' | 'surModifier'>) {
  const r = rappel(rando.prevenu);
  if (!r) return null;
  const plusTard = new Date(Math.max(Date.now(), r.alerte.getTime()) + 2 * 3_600_000);
  return (
    <section id="nav-prevenu" className={r.presse ? 'but alerte' : 'but'} aria-label="Proche prévenu">
      <small>Votre proche</small>
      <p>{r.alerte.getTime() < Date.now() ? '⚠ A pu appeler les secours depuis' : 'Appellera les secours à partir du'} {direInstant(r.alerte)}, sans nouvelles de vous.</p>
      <div className="ligne">
        <a className="btn" href={lienSms('', messageRetour(rando))}>SMS : tout va bien</a>
        <a className="btn" href={lienSms('', messageRetard(plusTard))} onClick={() => surModifier({ prevenu: plusTard.getTime() })}>SMS : 2 h de plus</a>
        <button type="button" className="btn" onClick={() => surModifier({ prevenu: undefined })}>C’est fait, ne plus rappeler</button>
      </div>
    </section>
  );
}
