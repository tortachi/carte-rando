// Se situer : le GPS s'allume à la demande, le temps de s'orienter, puis s'éteint seul. Avancement et positions gardés.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Position, Randonnee, Reglages } from '../types';
import { ajouterAuJournal, ecrireValeur, effacerSuivi, lireJournal, lireValeur, type PointJournal } from '../lib/db';
import { noter, noterDans } from '../lib/erreurs';
import { cumul, distance, passagesIci, positionA, projeter, situer, situerApres } from '../lib/geo';
import { azimutVers } from '../lib/panorama';
import type { Touche } from '../lib/secours';
import { useEcranAllume } from './useEcranAllume';
import { creerDetecteur, suivrePosition, type Releve } from '../lib/gps';

/** Le temps de lire la carte et de faire quelques pas dans la bonne direction. Au-delà, le GPS viderait la batterie pour rien. */
export const PHASE_MS = 120_000;
/** Inutile d'écrire l'avancement à chaque seconde. */
const PAS_ENREGISTRE_M = 20;
/** GPS éteint depuis plus longtemps : on a pu marcher loin, jusqu'à cette allure. */
const COUPURE_MS = 10 * 60_000;
const PORTEE_KMH = 6;
/** Au-delà, on n'a pas touché le parcours : l'avancement reste celui d'avant. */
const TOUCHER_M = 1000;

export interface Suivi {
  /** GPS allumé. */
  actif: boolean;
  /** Téléphone plein : les positions ne s'écrivent plus. */
  tracePerdue?: boolean;
  /** On s'est situé soi-même en touchant la carte, depuis l'ouverture. */
  touche?: Touche | null;
  /** Dernière position reçue ; elle reste après l'arrêt du GPS, `recu` dit son âge. */
  releve: Releve | null;
  ecart: number | null;
  /** Point du tracé le plus proche, et sa direction en degrés depuis le nord. */
  proche: Position | null;
  cap: number | null;
  /** Positions prises sur cette rando, dans l'ordre. */
  marchee: PointJournal[];
  hors: boolean;
  message: string;
  /** Distance parcourue le long du tracé, en mètres. */
  d: number;
  /** Allume le GPS pour une phase d'orientation ; déjà allumé, la phase repart de zéro. */
  /** Tous les endroits du parcours qui passent ici, en mètres : plusieurs sur un aller-retour. */
  passages?: number[];
  /** Corrige l'avancement quand le parcours repasse au même endroit. */
  placer?: (d: number) => void;
  demarrer: () => void;
  arreter: () => void;
  /** Sans GPS : se situer en touchant la carte. */
  situerA: (p: Position) => void;
  /** Refaire le même parcours : efface l'avancement et la trace réelle. */
  recommencer: () => Promise<void>;
}

const NEUF = { d: null as number | null, enregistre: -Infinity, journal: null as Position | null, trouve: false, le: null as number | null, phase: Infinity };

export function useSuivi(rando: Randonnee | null, reglages: Reglages): Suivi {
  const [actif, setActif] = useState(false);
  const [touche, setTouche] = useState<Touche | null>(null);
  const [tracePerdue, setTracePerdue] = useState(false);
  const [releve, setReleve] = useState<Releve | null>(null);
  const [ecart, setEcart] = useState<number | null>(null);
  const [proche, setProche] = useState<{ position: Position; cap: number } | null>(null);
  const [marchee, setMarchee] = useState<PointJournal[]>([]);
  const [hors, setHors] = useState(false);
  const [message, setMessage] = useState('');
  const [d, setD] = useState(0);
  const [passages, setPassages] = useState<number[]>([]);

  const dernier = useRef({ ...NEUF });
  const seuil = useRef(reglages.seuilM);
  seuil.current = reglages.seuilM;
  const stop = useRef<(() => void) | null>(null);
  const fin = useRef<ReturnType<typeof setTimeout>>(undefined);

  /** Éteint le GPS ; la dernière position reste à l'écran, avec son âge. */
  const eteindre = useCallback((avis: string) => {
    clearTimeout(fin.current);
    if (!stop.current) return;
    stop.current();
    stop.current = null;
    setActif(false);
    setMessage(avis);
  }, []);
  const arreter = useCallback(() => eteindre(''), [eteindre]);

  const oublier = useCallback(() => {
    arreter();
    setReleve(null);
    setEcart(null);
    setProche(null);
    setHors(false);
    setPassages([]);
    setMessage('');
  }, [arreter]);

  const id = rando?.id;
  // Changer de randonnée éteint le GPS et reprend l'avancement enregistré.
  useEffect(() => {
    oublier();
    setD(0);
    setTouche(null);
    dernier.current = { ...NEUF };
    setMarchee([]);
    if (id === undefined) return;
    let abandonne = false;
    // Des points ont pu s'ajouter pendant la lecture : ils suivent ceux qui étaient gardés.
    void lireJournal(id).then((gardes) => {
      if (abandonne) return;
      dernier.current.le ??= gardes.at(-1)?.date ?? null;
      setMarchee((neufs) => (neufs[0] ? [...gardes.filter((p) => p.date < neufs[0]!.date), ...neufs] : gardes));
    })
      .catch(noterDans('chemin parcouru'));
    void lireValeur<number>(`avancement:${id}`).then((x) => {
      if (abandonne || x === undefined || dernier.current.d !== null) return;
      dernier.current.d = x;
      setD(x);
    }).catch(noterDans('avancement gardé'));
    return () => {
      abandonne = true;
    };
  }, [id, oublier]);

  // Écran éteint ou autre appli : on ne s'oriente plus, et une page cachée ne reçoit plus rien.
  useEffect(() => {
    const cacher = () => document.hidden && arreter();
    document.addEventListener('visibilitychange', cacher);
    return () => {
      document.removeEventListener('visibilitychange', cacher);
      clearTimeout(fin.current);
      stop.current?.();
      stop.current = null;
    };
  }, [arreter]);

  const avancer = useCallback(
    (x: number) => {
      dernier.current.d = x;
      setD(x);
      if (!rando || Math.abs(x - dernier.current.enregistre) < PAS_ENREGISTRE_M) return;
      dernier.current.enregistre = x;
      void ecrireValeur(`avancement:${rando.id}`, x).catch((e) => {
        noter('avancement', e);
        dernier.current.enregistre = -Infinity; // réessayé au prochain relevé
      });
    },
    [rando],
  );

  /** Après une coupure, le sens de la marche départage l'aller du retour. */
  const ouSurTrace = useCallback((ligne: Position[], distances: number[], p: Position) => {
    const { d: avant, le } = dernier.current;
    const absence = le === null ? 0 : Date.now() - le;
    dernier.current.le = Date.now();
    return avant !== null && absence > COUPURE_MS
      ? situerApres(ligne, distances, p, avant, (absence / 3_600_000) * PORTEE_KMH * 1000)
      : situer(ligne, distances, p, avant);
  }, []);

  const demarrer = useCallback(() => {
    if (!rando) return;
    if (!('geolocation' in navigator)) return setMessage('Pas de GPS sur cet appareil.');
    clearTimeout(fin.current);
    fin.current = setTimeout(() => eteindre(dernier.current.trouve ? '' : 'Position introuvable : allez à découvert, loin des parois, et réessayez.'), PHASE_MS);
    if (stop.current) return;
    const detecter = creerDetecteur(() => seuil.current);
    const distances = cumul(rando.ligne);
    // Au même endroit deux heures plus tard, une position de plus dit que l'on était en pause.
    Object.assign(dernier.current, { trouve: false, journal: null, phase: Date.now() - 5000 }); // l'heure du GPS retarde parfois un peu
    setActif(true);
    setTouche(null);
    setMessage('Recherche du GPS…');
    stop.current = suivrePosition(
      (r) => {
        dernier.current.trouve = true;
        setMessage('');
        setReleve(r);
        const { ecart: e, d: auPlusPres } = projeter(rando.ligne, r.position);
        setEcart(e);
        const but = positionA(rando.ligne, auPlusPres);
        // Plus près que l'erreur du GPS, la direction serait un hasard.
        setProche(e > Math.max(15, r.precision) ? { position: but, cap: azimutVers(r.position, but) } : null);
        setHors(detecter(e, r.precision).hors);
        // Loin du tracé ou relevé imprécis : on garde le dernier avancement connu.
        const situe = e < 300 && r.precision <= 100;
        if (situe) avancer(ouSurTrace(rando.ligne, distances, r.position).d);
        setPassages(situe ? passagesIci(rando.ligne, distances, r.position) : []);
        const avant = dernier.current.journal;
        if (r.precision <= 50 && (!avant || distance(avant, r.position) > 10)) {
          dernier.current.journal = r.position;
          const point: PointJournal = {
            rando: rando.id, date: r.date, position: r.position, precision: r.precision,
            ...(situe ? { d: dernier.current.d! } : {}),
          };
          setMarchee((m) => [...m, point]);
          void ajouterAuJournal(point).then(() => setTracePerdue(false), (e) => {
            setTracePerdue(true);
            noter('trace marchée', e);
          });
        }
      },
      (erreur) => {
        if (erreur === 'signal') return setMessage('Signal GPS faible : recherche en cours…');
        arreter();
        setMessage(erreur === 'refus' ? 'GPS refusé : autorisez la localisation.' : 'Pas de GPS sur cet appareil.');
      },
    );
  }, [rando, arreter, eteindre, avancer, ouSurTrace]);

  const placer = useCallback((x: number) => {
    if (!rando) return;
    avancer(x);
    // Les positions de cette phase avaient été rangées sur l'autre passage.
    const distances = cumul(rando.ligne);
    const corriges = marchee.map((p) => (p.d === undefined || p.date < dernier.current.phase ? p : { ...p, d: situer(rando.ligne, distances, p.position, x).d }));
    setMarchee(corriges);
    void Promise.all(corriges.filter((p, i) => p !== marchee[i]).map(ajouterAuJournal)).catch(noterDans('trace marchée'));
  }, [rando, avancer, marchee]);

  // Seulement pendant une phase d'orientation : l'écran ne doit pas s'éteindre pendant qu'on lit la carte.
  useEcranAllume(actif);

  const situerA = useCallback(
    (p: Position) => {
      if (!rando || stop.current) return;
      oublier(); // la position touchée remplace celle du GPS, plus ancienne
      setTouche({ position: p, date: Date.now() });
      // Sur un aller-retour, le dernier avancement dit de quel passage il s'agit ; loin du tracé, il ne change pas.
      const distances = cumul(rando.ligne);
      dernier.current.phase = Infinity;
      if (projeter(rando.ligne, p).ecart >= TOUCHER_M) return;
      avancer(ouSurTrace(rando.ligne, distances, p).d);
      setPassages(passagesIci(rando.ligne, distances, p));
    },
    [rando, avancer, oublier, ouSurTrace],
  );

  const recommencer = useCallback(async () => {
    if (!rando) return;
    oublier();
    setTouche(null);
    await effacerSuivi(rando.id);
    dernier.current = { ...NEUF };
    setD(0);
    setMarchee([]);
  }, [rando, oublier]);

  return { actif, tracePerdue, touche, releve, ecart, proche: proche?.position ?? null, cap: proche?.cap ?? null, marchee, hors, message, d, passages, placer, demarrer, arreter, situerA, recommencer };
}
