// Commerces et repas le long du parcours, village par village.
import Icone from './Icone';
import { memo, useState } from 'react';
import { formaterJour } from '../lib/dates';
import { direHoraires, haltes, peutRevoir, plusLongSansCourses, SIGNES, type Halte } from '../lib/ravitaillement';
import { ajouter, encoreLa } from '../lib/signalements';
import { formaterDistance } from '../lib/temps';
import type { Commerce, Signalement } from '../types';
import { AEnvoyer, Signaler } from './Signaler';

const km = (m: number) => (m / 1000).toFixed(1).replace('.', ',');

export function LigneCommerce({ c, signalements, surSignalements }: { c: Commerce; signalements: Signalement[] | undefined; surSignalements: (l: Signalement[]) => void }) {
  const deja = signalements?.find((s) => s.commerce === c.id);
  return (
    <>
      <strong>{SIGNES[c.type]} {c.nom}</strong>
      <small>{c.nature} · km {km(c.d)} · à {Math.round(c.ecart / 10) * 10} m du parcours</small>
      <small>{c.horaires ? direHoraires(c.horaires) : 'horaires inconnus'}{c.majLe && ` · fiche du ${formaterJour(c.majLe)} ${c.majLe.slice(0, 4)}`}</small>
      {c.tel && <a className="btn" href={`tel:${c.tel.replace(/[^+\d]/g, '')}`}>Appeler {c.tel}</a>}
      <Signaler c={c} deja={deja} surSignaler={(s) => surSignalements(ajouter(signalements, s))} />
    </>
  );
}

interface Props {
  commerces: Commerce[];
  signalements: Signalement[] | undefined;
  /** Dernière lecture de tout le parcours. */
  luLe: number | undefined;
  total: number;
  surSignalements: (l: Signalement[]) => void;
  /** Relit un seul village ; renvoie ce qui a changé, en clair. */
  surRevoir: (h: Halte) => Promise<string>;
}

function Ravitaillement({ commerces, signalements, luLe, total, surSignalements, surRevoir }: Props) {
  const [revue, setRevue] = useState<{ de: number; texte: string; enCours: boolean } | null>(null);
  const ouverts = encoreLa(commerces, signalements);
  const vide = plusLongSansCourses(ouverts, total);
  const magasins = ouverts.filter((c) => c.type !== 'repas').length;
  const revoir = async (h: Halte) => {
    setRevue({ de: h.de, texte: 'Lecture : jusqu’à une minute…', enCours: true });
    const texte = await surRevoir(h).catch(() => 'Le service ne répond pas : l’ancienne liste est gardée. Réessayez plus tard.');
    setRevue({ de: h.de, texte, enCours: false });
  };
  return (
    <>
      <AEnvoyer signalements={signalements ?? []} surChange={surSignalements} />
      <details className="fiche">
        <summary><Icone nom="panier" /><span>Ravitaillement {commerces.length ? `(${commerces.length})` : ': rien de connu à moins de 1 km'}</span></summary>
        {magasins > 0
          ? <p>Plus long trajet sans magasin connu : <strong>{formaterDistance(vide.a - vide.de)}</strong>, du km {km(vide.de)} au km {km(vide.a)}.</p>
          : <p className="alerte">Aucun magasin connu à moins de 1 km : emportez toute votre nourriture ou réservez vos repas.</p>}
        {haltes(commerces).map((h) => {
          const vuLe = h.commerces.reduce((m, c) => Math.min(m, c.verifieLe ?? luLe ?? 0), Infinity);
          return (
            <details key={h.de} className="fiche">
              <summary>km {km(h.de)}{h.a - h.de > 100 && ` à ${km(h.a)}`} : {(['courses', 'pain', 'repas'] as const).flatMap((t) => {
                const n = h.commerces.filter((c) => c.type === t).length;
                return n ? [`${SIGNES[t]} ${n}`] : [];
              }).join(' · ')}</summary>
              <ul className="liste">{h.commerces.map((c) => <li key={`${c.id}/${c.d}`}><LigneCommerce c={c} signalements={signalements} surSignalements={surSignalements} /></li>)}</ul>
              <div className="ligne">
                <button type="button" className="btn" disabled={revue?.enCours === true || !peutRevoir(vuLe)} onClick={() => void revoir(h)}>Revérifier ici</button>
                {vuLe > 0 && <small className="note">Lu le {new Date(vuLe).toLocaleDateString('fr-FR')}{!peutRevoir(vuLe) && ' : déjà à jour'}</small>}
              </div>
            </details>
          );
        })}
        {/* Hors des villages : un village dont tout a fermé disparaît, pas le message. */}
        {revue && <p role="status">km {km(revue.de)} : {revue.texte}</p>}
        <p className="note">© Les contributeurs d’OpenStreetMap (ODbL). Un commerce a pu fermer ou changer d’horaires depuis sa fiche : appelez, surtout hors saison.</p>
      </details>
    </>
  );
}

export default memo(Ravitaillement);
