// Temps de marche et difficulté : ceux de la rando en tête de fiche, ceux d'une journée sur une ligne.
import { COTES, coterEtape, coterRando, direTerrain } from '../lib/cotation';
import type { Etape } from '../lib/etapes';
import { formaterDuree } from '../lib/temps';
import type { Difficulte } from '../types';

/** À découper : une traversée entière d'un trait n'a pas de cote qui ait un sens. */
export function ChiffresRando({ etapes, difficulte, aDecouper }: { etapes: Etape[]; difficulte: Difficulte | undefined; aDecouper: boolean }) {
  const c = coterRando(etapes, difficulte);
  return (
    <>
      <div><dt>Temps de marche</dt><dd>{formaterDuree(c.heures)}</dd></div>
      <div><dt>Difficulté</dt><dd>{aDecouper ? 'à découper' : COTES[c.cote]}</dd></div>
    </>
  );
}

export function RaisonRando({ etapes, difficulte, total, aDecouper }: { etapes: Etape[]; difficulte: Difficulte | undefined; total: number; aDecouper: boolean }) {
  const c = coterRando(etapes, difficulte);
  const marches = etapes.filter((e) => !e.repos).length;
  return (
    <p className="note">
      {formaterDuree(c.avecPauses)} avec 15 min de pause par heure.{' '}
      {aDecouper ? 'Choisissez vos nuits pour connaître la difficulté de chaque jour.' : `${marches > 1 ? `Jour le plus dur : jour ${c.jour + 1}` : 'Difficulté'} (${c.raison}).`}{' '}
      {direTerrain(difficulte, total)}
    </p>
  );
}

export function CoteEtape({ etape, difficulte }: { etape: Pick<Etape, 'de' | 'a' | 'temps'>; difficulte: Difficulte | undefined }) {
  const { cote, raison } = coterEtape(etape, difficulte);
  return <span className={`cote cote-${cote}`}><b>{COTES[cote]}</b> <small className="note">{raison}</small></span>;
}
