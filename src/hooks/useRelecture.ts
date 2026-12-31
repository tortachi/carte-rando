// Relit d'office une donnée qui vieillit vite, quand le réseau revient ou que l'appli reprend l'écran.
import { useCallback, useEffect, useRef, useState } from 'react';
import { noter } from '../lib/erreurs';
import type { Randonnee } from '../types';

const VIEILLE_MS = 3 * 3_600_000;
/** Le service est gratuit et le réseau faible : pas plus d'un essai d'office par demi-heure. */
const ENTRE_ESSAIS_MS = 1_800_000;

export type EtatLecture = '' | 'lecture' | 'echec';
export interface Relecture { etat: EtatLecture; lire: () => Promise<void> }

/** `releveLe` : moment de la dernière lecture ; Infinity s'il n'y a rien à lire. */
export function useRelecture(quoi: string, rando: Randonnee, releveLe: number, relire: (r: Randonnee) => Promise<Partial<Randonnee>>, surModifier: (c: Partial<Randonnee>) => unknown): Relecture {
  const [etat, setEtat] = useState<EtatLecture>('');
  const actuel = useRef({ rando, releveLe, relire, surModifier });
  actuel.current = { rando, releveLe, relire, surModifier };
  const dernierEssai = useRef(0);
  const enCours = useRef(false);
  const monte = useRef(true);

  const lire = useCallback(async () => {
    if (enCours.current) return;
    enCours.current = true;
    dernierEssai.current = Date.now();
    setEtat('lecture');
    const { id } = actuel.current.rando;
    try {
      const lu = await actuel.current.relire(actuel.current.rando);
      // Une autre rando a pu être ouverte entre-temps.
      if (monte.current && actuel.current.rando.id === id) actuel.current.surModifier(lu);
      if (monte.current) setEtat('');
    } catch (e) {
      noter(quoi, e);
      if (monte.current) setEtat('echec');
    } finally {
      enCours.current = false;
    }
  }, [quoi]);

  useEffect(() => {
    monte.current = true;
    const siVieille = () => {
      const age = Date.now() - actuel.current.releveLe;
      if (navigator.onLine && document.visibilityState === 'visible' && age > VIEILLE_MS && Date.now() - dernierEssai.current > ENTRE_ESSAIS_MS) void lire();
    };
    siVieille();
    window.addEventListener('online', siVieille);
    document.addEventListener('visibilitychange', siVieille);
    return () => {
      monte.current = false;
      window.removeEventListener('online', siVieille);
      document.removeEventListener('visibilitychange', siVieille);
    };
  }, [rando.id, lire]);

  return { etat, lire };
}
