// Après la rando : une note, un mot, et une image à partager avec le tracé, le profil et les chiffres.
import { useState } from 'react';
import { dessinerAffiche } from '../lib/affiche';
import { noter } from '../lib/erreurs';
import { nomFichier, telechargerFichier } from '../lib/gpx';
import type { Perso, Randonnee, Reglages } from '../types';

export default function ApresRando({ rando, reglages, surPerso }: { rando: Randonnee; reglages: Reglages; surPerso: (p: Perso) => void }) {
  const { perso } = rando;
  const avis = perso?.avis ?? { note: 0, texte: '' };
  const [etat, setEtat] = useState('');
  async function partager() {
    setEtat('');
    try {
      const image = await dessinerAffiche(rando, reglages);
      const fichier = new File([image], `${nomFichier(rando.nom)}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [fichier] })) await navigator.share({ files: [fichier], title: rando.nom });
      else telechargerFichier(fichier.name, image, 'image/png');
    } catch (e) {
      if ((e as { name?: string }).name === 'AbortError') return; // partage refermé
      noter('image à partager', e);
      setEtat('Image impossible à créer.');
    }
  }
  return (
    <>
      <div className="etoiles" role="group" aria-label="Ma note">
        {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-label={`${n} étoile${n > 1 ? 's' : ''}`} aria-pressed={avis.note === n} onClick={() => surPerso({ ...perso, avis: { ...avis, note: avis.note === n ? 0 : n } })}>{n <= avis.note ? '★' : '☆'}</button>)}
      </div>
      <label className="bloc">À retenir pour la prochaine fois
        <textarea rows={3} maxLength={1000} defaultValue={avis.texte} placeholder="Bonne saison, passage pénible, où manger…" onBlur={(e) => e.target.value.trim() !== avis.texte && surPerso({ ...perso, avis: { ...avis, texte: e.target.value.trim() } })} />
      </label>
      <button type="button" className="btn" onClick={() => void partager()}>Image à partager</button>
      {etat && <p role="status">{etat}</p>}
      <p className="note">L’image montre le tracé et le profil prévus, sans carte ni heure. Votre note et votre mot n’y sont pas.</p>
    </>
  );
}
