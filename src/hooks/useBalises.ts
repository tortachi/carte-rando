// Les itinéraires balisés gardés pour la rando ouverte, lus seulement quand leur calque est coché.
import { useEffect, useState } from 'react';
import { lireBalises } from '../lib/db';
import type { BalisesGardees } from '../lib/balises';
import { noterDans } from '../lib/erreurs';

/** `luLe` change à chaque nouvelle lecture ; absent, rien n'est gardé. */
export function useBalises(id: string | undefined, luLe: number | undefined, voulues: boolean): BalisesGardees | null {
  const [lues, setLues] = useState<BalisesGardees | null>(null);
  useEffect(() => {
    setLues(null);
    if (!id || !luLe || !voulues) return;
    let abandonne = false;
    void lireBalises(id).then((b) => !abandonne && setLues(b ?? null)).catch(noterDans('sentiers balisés'));
    return () => {
      abandonne = true;
    };
  }, [id, luLe, voulues]);
  return lues;
}
