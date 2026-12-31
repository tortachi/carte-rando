// Ce que l'on a déjà marché, d'après toutes les traces du téléphone ; relu à l'ouverture d'une rando.
import { useEffect, useState } from 'react';
import { journees } from '../lib/carnet';
import { lireJournal, listerRandonnees } from '../lib/db';
import { relier } from '../lib/relier';
import { resumerPasse, type Passe } from '../lib/effort';
import { noterDans } from '../lib/erreurs';

export function usePasse(id: string): Passe {
  const [passe, setPasse] = useState<Passe>(null);
  useEffect(() => {
    let abandonne = false;
    void (async () => {
      const jours = [];
      // Une trace à la fois : toutes ensemble, de longues randos rempliraient la mémoire.
      for (const r of await listerRandonnees()) {
        if (abandonne) return;
        jours.push(...journees(relier(await lireJournal(r.id), r.ligne), r.profil));
      }
      if (!abandonne) setPasse(resumerPasse(jours));
    })().catch(noterDans('journées passées'));
    return () => {
      abandonne = true;
    };
  }, [id]);
  return passe;
}
