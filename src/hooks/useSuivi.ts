// Suivi pendant la marche : position, sortie de tracé, avancement, trace réelle, écran allumé.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Position, Randonnee, Reglages } from '../types';
import { alerter, preparerSon } from '../lib/alertes';
import { ajouterAuJournal, ecrireValeur, effacerSuivi, lireValeur } from '../lib/db';
import { cumul, distance, situer } from '../lib/geo';
import { preparerVoix } from '../lib/voix';
import { creerDetecteur, distanceAuTrace, suivrePosition, type Releve } from '../lib/gps';

const RAPPEL_MS = 60_000;
/** Inutile d'écrire l'avancement chaque seconde : cela use la batterie. */
const PAS_ENREGISTRE_M = 20;

export interface Suivi {
  actif: boolean;
  releve: Releve | null;
  ecart: number | null;
  hors: boolean;
  message: string;
  /** Distance parcourue le long du tracé, en mètres. */
  d: number;
  demarrer: () => void;
  arreter: () => void;
  /** Sans GPS : se situer en touchant la carte. */
  situerA: (p: Position) => void;
  /** Refaire le même parcours : efface l'avancement et la trace réelle. */
  recommencer: () => Promise<void>;
}

export function useSuivi(rando: Randonnee | null, reglages: Reglages): Suivi {
  const [actif, setActif] = useState(false);
  const [releve, setReleve] = useState<Releve | null>(null);
  const [ecart, setEcart] = useState<number | null>(null);
  const [hors, setHors] = useState(false);
  const [message, setMessage] = useState('');
  const [d, setD] = useState(0);

  const dernier = useRef({ d: null as number | null, enregistre: -Infinity, journal: null as Position | null, alerte: 0 });
  const options = useRef(reglages);
  options.current = reglages;
  const stop = useRef<(() => void) | null>(null);

  const arreter = useCallback(() => {
    stop.current?.();
    stop.current = null;
    setActif(false);
    setReleve(null);
    setEcart(null);
    setHors(false);
    setMessage('');
  }, []);

  // Changer de randonnée arrête le suivi et reprend l'avancement enregistré.
  useEffect(() => {
    arreter();
    setD(0);
    dernier.current = { d: null, enregistre: -Infinity, journal: null, alerte: 0 };
    if (!rando) return;
    let abandonne = false;
    void lireValeur<number>(`avancement:${rando.id}`).then((x) => {
      if (abandonne || x === undefined) return;
      dernier.current.d = x;
      setD(x);
    });
    return () => {
      abandonne = true;
    };
  }, [rando?.id, arreter]);

  useEffect(() => () => stop.current?.(), []);

  const avancer = useCallback(
    (x: number) => {
      dernier.current.d = x;
      setD(x);
      if (!rando || Math.abs(x - dernier.current.enregistre) < PAS_ENREGISTRE_M) return;
      dernier.current.enregistre = x;
      void ecrireValeur(`avancement:${rando.id}`, x).catch(() => {
        dernier.current.enregistre = -Infinity; // réessayé au prochain relevé
      });
    },
    [rando],
  );

  const demarrer = useCallback(() => {
    if (!rando || stop.current) return;
    preparerSon();
    if (options.current.voix) preparerVoix();
    const detecter = creerDetecteur(options.current.seuilM);
    const distances = cumul(rando.ligne);
    setActif(true);
    setMessage('Recherche du GPS…');
    stop.current = suivrePosition(
      (r) => {
        setMessage('');
        setReleve(r);
        const e = distanceAuTrace(r.position, rando.ligne);
        setEcart(e);
        const etat = detecter(e, r.precision);
        setHors(etat.hors);
        if (etat.hors && (etat.alerte || r.date - dernier.current.alerte > RAPPEL_MS)) {
          dernier.current.alerte = r.date;
          alerter(options.current);
        }
        // Loin du tracé ou relevé imprécis : on garde le dernier avancement connu.
        const situe = e < 300 && r.precision <= 100;
        if (situe) avancer(situer(rando.ligne, distances, r.position, dernier.current.d).d);
        const avant = dernier.current.journal;
        if (r.precision <= 50 && (!avant || distance(avant, r.position) > 10)) {
          dernier.current.journal = r.position;
          void ajouterAuJournal({
            rando: rando.id, date: r.date, position: r.position, precision: r.precision,
            ...(situe ? { d: dernier.current.d! } : {}),
          }).catch(() => {});
        }
      },
      (erreur) => {
        if (erreur === 'signal') return setMessage('Signal GPS faible : recherche en cours…');
        arreter();
        setMessage(erreur === 'refus' ? 'GPS refusé : autorisez la localisation.' : 'Pas de GPS sur cet appareil.');
      },
    );
  }, [rando, arreter, avancer]);

  // Une page web ne reçoit plus le GPS écran éteint : on garde l'écran allumé pendant le suivi.
  useEffect(() => {
    if (!actif) return;
    let verrou: WakeLockSentinel | undefined;
    let fini = false;
    const prendre = () => {
      if (document.hidden) return;
      void navigator.wakeLock?.request('screen').then((v) => {
        // Accordé après l'arrêt du suivi : le rendre, sinon l'écran resterait allumé.
        if (fini) return v.release();
        verrou = v;
      }).catch(() => {});
    };
    prendre();
    document.addEventListener('visibilitychange', prendre);
    return () => {
      fini = true;
      document.removeEventListener('visibilitychange', prendre);
      void verrou?.release();
    };
  }, [actif]);

  const situerA = useCallback(
    (p: Position) => {
      if (rando && !stop.current) avancer(situer(rando.ligne, cumul(rando.ligne), p, null).d);
    },
    [rando, avancer],
  );

  const recommencer = useCallback(async () => {
    if (!rando) return;
    arreter();
    await effacerSuivi(rando.id);
    dernier.current = { d: null, enregistre: -Infinity, journal: null, alerte: 0 };
    setD(0);
  }, [rando, arreter]);

  return { actif, releve, ecart, hors, message, d, demarrer, arreter, situerA, recommencer };
}
