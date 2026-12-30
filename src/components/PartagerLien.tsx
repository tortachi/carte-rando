// Partager le parcours par lien, et dire ce que le lien contient.
import { useState } from 'react';
import type { Randonnee } from '../types';
import { noter } from '../lib/erreurs';
import { ecrireLien } from '../lib/lien';

export default function PartagerLien({ rando }: { rando: Randonnee }) {
  const [etat, setEtat] = useState('');
  const partager = async () => {
    const lien = ecrireLien(rando, location.href.split(/[?#]/)[0]!);
    if (!lien) return setEtat('Parcours trop long pour un lien : envoyez plutôt le fichier.');
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title: rando.nom, url: lien });
        return setEtat('');
      }
      await navigator.clipboard.writeText(lien);
      setEtat('✓ Lien copié.');
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return; // feuille de partage refermée
      noter('partager un lien', e);
      setEtat('Le lien n’a pas pu être partagé. Envoyez plutôt le fichier.');
    }
  };
  return (
    <>
      <button type="button" className="btn" onClick={() => void partager()}>Partager par lien</button>
      <p className="note">Le lien contient le nom, le tracé à quelques mètres près et la date de départ : qui l’a voit où vous allez, et quand. Le fichier garde aussi vos nuits. Dans l’appli installée sur iPhone, il faut coller le lien dans la recherche.</p>
      {etat && <p role="status">{etat}</p>}
    </>
  );
}
