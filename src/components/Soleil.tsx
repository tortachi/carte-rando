// Soleil et ombre du relief pendant une étape, en bande colorée et en phrase.
import type { Ensoleillement, Lumiere } from '../lib/ensoleillement';
import { formaterDuree, formaterHeure } from '../lib/temps';

const NOMS: Record<Lumiere, string> = { soleil: 'au soleil', ombre: 'à l’ombre du relief', nuit: 'de nuit' };

export default function Soleil({ e, fuseau }: { e: Ensoleillement; fuseau?: string | undefined }) {
  const phrase = (Object.keys(NOMS) as Lumiere[]).filter((k) => e.heures[k] > 0.05).map((k) => `${formaterDuree(e.heures[k])} ${NOMS[k]}`).join(' · ');
  return (
    <span className="soleil">
      <span className="bande" aria-hidden="true">
        {e.troncons.map((t) => <i key={t.de} className={t.etat} style={{ flexGrow: t.a - t.de }} />)}
      </span>
      <span>☀️ {phrase}</span>
      <span className="note">
        {e.dernierSoleil ? `Au bout de l’étape, soleil jusqu’à ${formaterHeure(e.dernierSoleil, fuseau)}.` : 'Pas de soleil au bout de l’étape ce jour-là.'}
      </span>
    </span>
  );
}
