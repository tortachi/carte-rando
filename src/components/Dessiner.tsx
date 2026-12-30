// Panneau du tracé à la main : consignes, distance et montée en direct, actions, fin.
import { useMemo, useState, type FormEvent } from 'react';
import type { EtatDessin } from '../hooks/useDessin';
import { estFerme, horsChemin, versTrace } from '../lib/dessin';
import { enchainer } from '../lib/gareAGare';
import { longueur } from '../lib/geo';
import { chercherLieu, type Toponyme } from '../lib/sources/toponymes';
import { denivele, formaterDistance, formaterDuree, tempsRestant } from '../lib/temps';
import type { Position, Reglages, Trace } from '../types';

interface Props {
  etat: EtatDessin;
  reglages: Reglages;
  surCentrer: (p: Position) => void;
  surFini: (t: Trace) => void;
}

function Lieu({ surCentrer }: Pick<Props, 'surCentrer'>) {
  const [texte, setTexte] = useState('');
  const [lieux, setLieux] = useState<Toponyme[] | null>(null);
  const [panne, setPanne] = useState(false);
  const chercher = (e: FormEvent) => {
    e.preventDefault();
    if (!texte.trim()) return;
    setPanne(false);
    void chercherLieu(texte).then(setLieux, () => { setLieux(null); setPanne(true); });
  };
  return (
    <>
      <form className="ligne" role="search" onSubmit={chercher}>
        <input type="search" value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Village, col, lac…" aria-label="Aller à un lieu" />
        <button className="btn">Aller</button>
      </form>
      {panne && <p className="alerte">La recherche de lieu n’a pas répondu.</p>}
      {lieux && (
        <ul className="liste">
          {lieux.length === 0 && <li className="note">Aucun lieu de ce nom en France.</li>}
          {lieux.map((l) => (
            <li key={`${l.nom}-${l.position.join()}`}>
              <button type="button" className="choix" onClick={() => { surCentrer(l.position); setLieux(null); }}><strong>{l.nom}</strong><small>{l.detail}</small></button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function Dessiner({ etat, reglages, surCentrer, surFini }: Props) {
  const { base, dessin, ligne, variante } = etat;
  const [nom, setNom] = useState(base ? `${base.nom.replace(/ \(variante\)$/, '')} (variante)` : 'Mon parcours');
  const metres = useMemo(() => longueur(ligne), [ligne]);
  const releves = dessin.troncons.every((t) => t.profil);
  const sansRelief = dessin.troncons.some((t) => t.profil && !t.profil.some((p) => p.alt !== null));
  const { plus, moins, heures } = useMemo(() => {
    const { profil } = enchainer(dessin.troncons.map((t) => ({ ligne: t.ligne, profil: t.profil ?? [] })));
    return { ...denivele(profil.map((p) => p.alt)), heures: tempsRestant(profil, 0, metres, reglages).heures };
  }, [dessin, metres, reglages]);
  const droit = horsChemin(dessin);
  const fini = variante?.ligne ?? (base ? null : ligne);
  const n = dessin.points.length;

  return (
    <div className="volet">
      <button type="button" className="btn" onClick={() => etat.fermer(n === 0)}>← Fermer</button>
      <h2>{base ? 'Faire une variante' : 'Tracer mon parcours'}</h2>
      <p>
        {base
          ? n === 0 ? 'Touchez le parcours à l’endroit où le quitter.' : variante ? 'La variante rejoint le parcours. Vous pouvez la garder.' : 'Touchez les endroits où passer, puis le parcours là où le rejoindre.'
          : n === 0 ? 'Touchez la carte au départ, puis aux endroits où passer : l’appli suit les chemins.' : 'Continuez, ou terminez. Un point se déplace en le faisant glisser.'}
      </p>
      {n === 0 && <Lieu surCentrer={surCentrer} />}
      {n > 1 && (
        <p>
          <strong>{formaterDistance(metres)}</strong>
          {sansRelief ? ' · montée inconnue' : releves ? ` · + ${plus} m · − ${moins} m · ${formaterDuree(heures)} de marche` : ' · relief en cours…'}
          {releves && !sansRelief && !base && heures > reglages.heuresParJour && ` · environ ${Math.ceil(heures / reglages.heuresParJour)} jours`}
          {variante && <small className="note"> au lieu de {formaterDistance(variante.a - variante.de)} ; parcours entier : {formaterDistance(longueur(variante.ligne))}</small>}
        </p>
      )}
      <p role="status">{etat.occupe ? 'Calcul du chemin…' : etat.message}</p>
      <label className="coche"><input type="checkbox" checked={etat.droit} onChange={(e) => etat.setDroit(e.target.checked)} /><span>Hors chemin<small className="note"> relier les prochains points en ligne droite</small></span></label>
      <div className="ligne">
        <button type="button" className="btn" disabled={!etat.peutAnnuler || etat.occupe} onClick={etat.annuler}>↶ Annuler</button>
        <button type="button" className="btn" disabled={!n || etat.occupe} onClick={() => etat.enlever(n - 1)}>Retirer le dernier point</button>
        {!base && <button type="button" className="btn" disabled={n < 2 || estFerme(dessin) || etat.occupe} onClick={etat.revenir}>Revenir par le même chemin</button>}
        {!base && <button type="button" className="btn" disabled={n < 3 || estFerme(dessin) || etat.occupe} onClick={etat.boucler}>Fermer la boucle</button>}
      </div>
      {droit > 50 && <p className="alerte">{formaterDistance(droit)} hors chemin : terrain et obstacles inconnus. Regardez la carte de près.</p>}
      {n > 1 && (
        <form onSubmit={(e) => { e.preventDefault(); if (fini && !etat.occupe) surFini(versTrace(nom.trim() || 'Mon parcours', fini, base)); }}>
          <label className="bloc">Nom<input type="text" value={nom} maxLength={80} onChange={(e) => setNom(e.target.value)} /></label>
          <button className="btn main" disabled={!fini || etat.occupe}>{base ? 'Garder cette variante' : 'Terminer'}</button>
        </form>
      )}
      <p className="note">
        Pour voir les sentiers balisés : « Calques ». Le chemin calculé est le plus court d’après l’IGN : il peut suivre une route, traverser un terrain privé ou un sentier fermé. France seulement ; ailleurs, « Hors chemin ».
      </p>
    </div>
  );
}
