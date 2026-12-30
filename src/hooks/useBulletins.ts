// Alertes du jour : le dernier fichier lu reste sur le téléphone, et se relit dès que le réseau revient.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { lireBulletins, territoiresDe, URL_BULLETINS, type Bulletins, type Territoires } from '../lib/bulletins';
import { ecrireValeur, lireValeur } from '../lib/db';
import { noter, noterDans } from '../lib/erreurs';
import { lireJson } from '../lib/http';
import type { Position } from '../types';

const CLE = 'bulletins';
/** Le fichier est refait toutes les heures. */
const ENTRE_LECTURES_MS = 1_800_000;

export interface EtatBulletins {
  bulletins: Bulletins | null;
  territoires: Territoires | null;
  etat: '' | 'lecture' | 'echec';
  lire: () => Promise<void>;
}

export function useBulletins(ligne: Position[]): EtatBulletins {
  const [bulletins, setBulletins] = useState<Bulletins | null>(null);
  const [territoires, setTerritoires] = useState<Territoires | null>(null);
  const [etat, setEtat] = useState<EtatBulletins['etat']>('');
  const monte = useRef(true);
  const [enCours, dernier] = [useRef(false), useRef(0)];

  useEffect(() => {
    let abandonne = false;
    setTerritoires(null);
    territoiresDe(ligne).then((t) => !abandonne && setTerritoires(t)).catch(noterDans('départements traversés'));
    return () => { abandonne = true; };
  }, [ligne]);

  const lire = useCallback(async () => {
    if (enCours.current) return;
    enCours.current = true;
    dernier.current = Date.now();
    setEtat('lecture');
    try {
      const brut = await lireJson<unknown>(URL_BULLETINS, 'Alertes du jour', 20_000);
      const lu = lireBulletins(brut);
      if (monte.current) setBulletins(lu);
      await ecrireValeur(CLE, brut);
      if (monte.current) setEtat('');
    } catch (e) {
      noter('alertes du jour', e);
      if (monte.current) setEtat('echec');
    } finally {
      enCours.current = false;
    }
  }, [enCours, dernier]);

  useEffect(() => {
    monte.current = true;
    // Le réseau peut répondre avant la mémoire du téléphone : le plus récent reste.
    void lireValeur<unknown>(CLE).then((v) => {
      if (v && monte.current) setBulletins((actuel) => actuel ?? lireBulletins(v));
    }).catch(noterDans('alertes gardées'));
    const siVieux = () => {
      if (navigator.onLine && document.visibilityState === 'visible' && Date.now() - dernier.current > ENTRE_LECTURES_MS) void lire();
    };
    siVieux();
    window.addEventListener('online', siVieux);
    document.addEventListener('visibilitychange', siVieux);
    return () => {
      monte.current = false;
      window.removeEventListener('online', siVieux);
      document.removeEventListener('visibilitychange', siVieux);
    };
  }, [lire, dernier]);

  return useMemo(() => ({ bulletins, territoires, etat, lire }), [bulletins, territoires, etat, lire]);
}
