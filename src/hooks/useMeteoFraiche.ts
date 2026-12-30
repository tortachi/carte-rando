// En marche, relit la météo seule dès que le réseau revient : une prévision vieillit en quelques heures.
import { useCallback, useEffect, useRef, useState } from 'react';
import { pointsHauts, releverMeteo } from '../lib/meteo';
import { noter } from '../lib/erreurs';
import type { Randonnee } from '../types';

const VIEILLE_MS = 3 * 3_600_000;
/** Le service est gratuit et le réseau faible : pas plus d'un essai d'office par demi-heure. */
const ENTRE_ESSAIS_MS = 1_800_000;

export type EtatMeteo = '' | 'lecture' | 'echec';

export function useMeteoFraiche(rando: Randonnee, surModifier: (c: Partial<Randonnee>) => void): { etat: EtatMeteo; lire: () => Promise<void> } {
  const [etat, setEtat] = useState<EtatMeteo>('');
  const actuel = useRef({ rando, surModifier });
  actuel.current = { rando, surModifier };
  const dernierEssai = useRef(0);
  const enCours = useRef(false);
  const monte = useRef(true);

  const lire = useCallback(async () => {
    if (enCours.current) return;
    enCours.current = true;
    dernierEssai.current = Date.now();
    setEtat('lecture');
    const { id, ligne, profil } = actuel.current.rando;
    try {
      const meteo = await releverMeteo(pointsHauts(ligne, profil));
      // Une autre rando a pu être ouverte entre-temps.
      if (monte.current && actuel.current.rando.id === id) actuel.current.surModifier({ meteo });
      if (monte.current) setEtat('');
    } catch (e) {
      noter('météo en marche', e);
      if (monte.current) setEtat('echec');
    } finally {
      enCours.current = false;
    }
  }, []);

  useEffect(() => {
    monte.current = true;
    const siVieille = () => {
      const age = Date.now() - (actuel.current.rando.meteo?.releveLe ?? 0);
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
