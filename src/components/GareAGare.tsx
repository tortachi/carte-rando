// Choix des gares à relier à pied au parcours, puis création d'une rando qui part de là.
import { useMemo, useState } from 'react';
import { SIGNES_TRANSPORT } from '../lib/calques';
import { sansTrain } from '../lib/desserte';
import { noter } from '../lib/erreurs';
import { garesARelier, relier, type GareReliable } from '../lib/gareAGare';
import { POINTS_MAX } from '../lib/partage';
import { formaterDistance } from '../lib/temps';
import type { Randonnee } from '../types';

/** Plus loin, c'est une demi-journée de marche : on le propose, sans le choisir d'avance. */
const CHOISIE_M = 6000;
const choisie = (l: GareReliable[]): string => l.find((g) => g.pied <= CHOISIE_M)?.gare.id ?? '';

export default function GareAGare({ rando, surCreer }: { rando: Randonnee; surCreer: (r: Randonnee) => Promise<void> }) {
  const gares = useMemo(() => garesARelier(rando), [rando]);
  const [depart, setDepart] = useState(() => choisie(gares.depart));
  const [arrivee, setArrivee] = useState(() => choisie(gares.arrivee));
  const [etat, setEtat] = useState('');
  const [occupe, setOccupe] = useState(false);
  if (!gares.depart.length && !gares.arrivee.length) return null;

  async function creer() {
    setOccupe(true);
    setEtat('Recherche du chemin et du relief…');
    try {
      const nouvelle = await relier(rando, gares.depart.find((g) => g.gare.id === depart)?.gare, gares.arrivee.find((g) => g.gare.id === arrivee)?.gare);
      if (nouvelle.ligne.length > POINTS_MAX) setEtat('Tracé trop détaillé pour y ajouter ce chemin : refaites la rando sur une portion plus courte.');
      else await surCreer(nouvelle).catch((e) => {
        noter('enregistrer de gare à gare', e);
        setEtat('Enregistrement impossible : le téléphone manque peut-être de place.');
      });
    } catch (e) {
      noter('de gare à gare', e);
      setEtat(navigator.onLine ? 'Chemin indisponible. Réessayez dans un moment.' : 'Pas de réseau : ce calcul a besoin d’une connexion.');
    }
    setOccupe(false);
  }
  const choix = (titre: string, liste: GareReliable[], valeur: string, changer: (v: string) => void) => liste.length > 0 && (
    <label className="bloc">{titre}{' '}
      <select value={valeur} onChange={(e) => changer(e.target.value)}>
        {liste.map(({ gare, pied }) => <option key={gare.id} value={gare.id}>{SIGNES_TRANSPORT[gare.type]} {gare.nom}{sansTrain(gare) && ' – sans train'} (+ {formaterDistance(pied)})</option>)}
        <option value="">rien à ajouter</option>
      </select>
    </label>
  );
  return (
    <div className="fiche">
      <h4>Marcher depuis la gare</h4>
      {choix('Au départ', gares.depart, depart, setDepart)}
      {choix('À l’arrivée', gares.arrivee, arrivee, setArrivee)}
      <button type="button" className="btn" disabled={occupe || (!depart && !arrivee)} onClick={() => void creer()}>Créer la rando avec ces chemins</button>
      {etat && <p role="status">{etat}</p>}
      <p className="note">Une nouvelle rando est créée, celle-ci reste. Ce chemin est le plus court d’après l’IGN, souvent au bord d’une route et sans balisage : regardez-le sur la carte. Il faudra télécharger ses cartes et revoir vos nuits.</p>
    </div>
  );
}
