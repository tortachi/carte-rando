// Cartes des randos finies : proposées à l'effacement, la rando et sa trace restent.
import { useCallback, useEffect, useState } from 'react';
import { direPoids } from '../lib/cartes';
import { aujourdHui } from '../lib/dates';
import { compterTuiles, retirerToutesCartes } from '../lib/db';
import { noter, noterDans } from '../lib/erreurs';
import { estFinie } from '../lib/finies';
import { OCTETS_PAR_TUILE } from '../lib/tiles';
import type { Randonnee, Reglages } from '../types';

/** En dessous, le gain ne vaut pas qu'on en parle. */
const MIN_TUILES = 300;

export default function LibererPlace({ randos, reglages, surChangement }: { randos: Randonnee[]; reglages: Reglages; surChangement: () => Promise<void> }) {
  const [liste, setListe] = useState<{ rando: Randonnee; tuiles: number }[]>([]);
  const [etat, setEtat] = useState('');
  const [occupe, setOccupe] = useState(false);
  const relire = useCallback(async () => {
    const l = [];
    for (const rando of randos) if (estFinie(rando, reglages, aujourdHui())) l.push({ rando, tuiles: await compterTuiles(rando.id) });
    setListe(l.filter((x) => x.tuiles >= MIN_TUILES));
  }, [randos, reglages]);
  useEffect(() => void relire().catch(noterDans('place des cartes')), [relire]);

  async function retirer(quoi: typeof liste) {
    setOccupe(true);
    setEtat('Suppression…');
    try {
      for (const { rando } of quoi) await retirerToutesCartes(rando.id);
      setEtat('✓ Cartes retirées.');
      await surChangement();
      await relire();
    } catch (e) {
      noter('libérer la place', e);
      setEtat('Suppression incomplète. Réessayez.');
    }
    setOccupe(false);
  }
  if (!liste.length) return etat ? <p role="status">{etat}</p> : null;
  const poids = (l: typeof liste) => direPoids(l.reduce((s, x) => s + x.tuiles, 0) * OCTETS_PAR_TUILE);
  return (
    <details className="fiche">
      <summary>Libérer de la place : jusqu’à {poids(liste)}</summary>
      <p className="note">Cartes de randos finies. Les randos, traces et photos restent ; les cartes se retéléchargent.</p>
      <ul className="liste">
        {liste.map((x) => (
          <li key={x.rando.id} className="ligne">
            <span>{x.rando.nom}<small>environ {poids([x])}</small></span>
            <button type="button" className="btn" disabled={occupe} aria-label={`Retirer les cartes de ${x.rando.nom}`} onClick={() => void retirer([x])}>Retirer</button>
          </li>
        ))}
      </ul>
      {liste.length > 1 && <button type="button" className="btn" disabled={occupe} onClick={() => void retirer(liste)}>Tout retirer</button>}
      {etat && <p role="status">{etat}</p>}
    </details>
  );
}
