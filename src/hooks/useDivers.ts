// Fiche médicale, modèles de sac et objectif de l'année : lus et écrits pour toutes les randos.
import { useCallback, useEffect, useState } from 'react';
import { ecrireValeur, lireValeur } from '../lib/db';
import { noter } from '../lib/erreurs';
import { lireDivers, type Divers } from '../lib/perso';

/** null tant que ce n'est pas lu : écrire avant effacerait ce qui est gardé. `changer` : faux si rien n'a été enregistré. */
export function useDivers(): { divers: Divers | null; changer: (c: Partial<Divers>) => Promise<boolean> } {
  const [divers, setDivers] = useState<Divers | null>(null);
  useEffect(() => {
    let abandonne = false;
    void lireValeur('divers').then((v) => !abandonne && setDivers(lireDivers(v))).catch((e) => noter('fiche et modèles', e));
    return () => {
      abandonne = true;
    };
  }, []);
  const changer = useCallback(async (c: Partial<Divers>) => {
    try {
      // Relus : un autre écran a pu écrire entre-temps.
      const neufs = lireDivers({ ...lireDivers(await lireValeur('divers')), ...c });
      await ecrireValeur('divers', neufs);
      setDivers(neufs);
      return true;
    } catch (e) {
      noter('fiche et modèles', e);
      return false;
    }
  }, []);
  return { divers, changer };
}
