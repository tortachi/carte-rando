// Suivi pendant la marche : position, sortie de tracé, avancement, trace réelle, écran allumé.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Position, Randonnee, Reglages } from '../types';
import { alerter, preparerSon } from '../lib/alertes';
import { ajouterAuJournal, ecrireValeur, effacerSuivi, lireJournal, lireValeur, type PointJournal } from '../lib/db';
import { noter, noterDans } from '../lib/erreurs';
import { cumul, distance, positionA, projeter, situer } from '../lib/geo';
import { azimutVers } from '../lib/panorama';
import { dire, preparerVoix } from '../lib/voix';
import type { Touche } from '../lib/secours';
import { useEcranAllume } from './useEcranAllume';
import { creerDetecteur, suivrePosition, type Releve } from '../lib/gps';

const RAPPEL_MS = 60_000;
/** Inutile d'écrire l'avancement chaque seconde : cela use la batterie. */
const PAS_ENREGISTRE_M = 20;
/** Sans position exploitable pendant ce délai, le tracé n'est plus surveillé : on prévient une fois et on relance le GPS. */
export const SILENCE_MS = 300_000;
/** Au-delà, on n'a pas touché le parcours : l'avancement reste celui d'avant. */
const TOUCHER_M = 1000;
const RONDE_MS = 30_000;
/** Appli fermée par le téléphone depuis moins longtemps : on est sans doute encore en marche. */
export const REPRISE_MS = 3 * 3_600_000;

/** Écrit tant que le suivi tourne, effacé quand on l'arrête soi-même. */
interface EnMarche {
  rando: string;
  date: number;
}

export interface Suivi {
  actif: boolean;
  /** Relancé tout seul après une fermeture : son et vibration attendent un appui. */
  repris?: boolean;
  activerAlertes?: () => void;
  /** Téléphone plein : la trace marchée ne s'écrit plus. */
  tracePerdue?: boolean;
  /** On s'est situé soi-même en touchant la carte, depuis l'ouverture. */
  touche?: Touche | null;
  releve: Releve | null;
  ecart: number | null;
  /** Point du tracé le plus proche, et sa direction en degrés depuis le nord. */
  proche: Position | null;
  cap: number | null;
  /** Chemin réellement marché sur cette rando, dans l'ordre. */
  marchee: PointJournal[];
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
  const [repris, setRepris] = useState(false);
  const [touche, setTouche] = useState<Touche | null>(null);
  const [tracePerdue, setTracePerdue] = useState(false);
  const [releve, setReleve] = useState<Releve | null>(null);
  const [ecart, setEcart] = useState<number | null>(null);
  const [proche, setProche] = useState<{ position: Position; cap: number } | null>(null);
  const [marchee, setMarchee] = useState<PointJournal[]>([]);
  const [hors, setHors] = useState(false);
  const [message, setMessage] = useState('');
  const [d, setD] = useState(0);

  const dernier = useRef({ d: null as number | null, enregistre: -Infinity, journal: null as Position | null, alerte: 0, utile: 0, marque: 0, prevenu: false });
  const options = useRef(reglages);
  options.current = reglages;
  const stop = useRef<(() => void) | null>(null);

  const relancer = useRef<() => void>(() => {});
  const demarrerRef = useRef<() => void>(() => {});

  const couper = useCallback(() => {
    stop.current?.();
    stop.current = null;
    setActif(false);
    setRepris(false);
    setReleve(null);
    setEcart(null);
    setProche(null);
    setHors(false);
    setMessage('');
  }, []);

  const arreter = useCallback(() => {
    couper();
    void ecrireValeur('enMarche', null).catch(noterDans('suivi en marche'));
  }, [couper]);

  const id = rando?.id;
  // Changer de randonnée arrête le suivi et reprend l'avancement enregistré.
  useEffect(() => {
    couper();
    setD(0);
    setTouche(null);
    dernier.current = { d: null, enregistre: -Infinity, journal: null, alerte: 0, utile: 0, marque: 0, prevenu: false };
    setMarchee([]);
    if (id === undefined) return;
    let abandonne = false;
    // Des points ont pu s'ajouter pendant la lecture : ils suivent ceux qui étaient gardés.
    void lireJournal(id).then((gardes) => !abandonne && setMarchee((neufs) => (neufs[0] ? [...gardes.filter((p) => p.date < neufs[0]!.date), ...neufs] : gardes)))
      .catch(noterDans('chemin parcouru'));
    void (async () => {
      const x = await lireValeur<number>(`avancement:${id}`);
      const marche = await lireValeur<EnMarche | null>('enMarche');
      if (abandonne) return;
      if (x !== undefined && dernier.current.d === null) {
        dernier.current.d = x;
        setD(x);
      }
      // Le téléphone a fermé l'appli pendant la marche : le suivi reprend, sinon plus rien ne surveille le tracé.
      if (marche?.rando !== id || Date.now() - marche.date > REPRISE_MS || stop.current) return;
      demarrerRef.current();
      setRepris(true);
    })().catch(noterDans('reprise du suivi'));
    return () => {
      abandonne = true;
    };
  }, [id, couper]);

  useEffect(() => () => stop.current?.(), []);

  const avancer = useCallback(
    (x: number) => {
      dernier.current.d = x;
      setD(x);
      if (!rando || Math.abs(x - dernier.current.enregistre) < PAS_ENREGISTRE_M) return;
      dernier.current.enregistre = x;
      if (stop.current && Date.now() - dernier.current.marque > SILENCE_MS) {
        dernier.current.marque = Date.now();
        void ecrireValeur('enMarche', { rando: rando.id, date: Date.now() } satisfies EnMarche).catch(noterDans('suivi en marche'));
      }
      void ecrireValeur(`avancement:${rando.id}`, x).catch((e) => {
        noter('avancement', e);
        dernier.current.enregistre = -Infinity; // réessayé au prochain relevé
      });
    },
    [rando],
  );

  const demarrer = useCallback(() => {
    if (!rando || stop.current) return;
    // Avant tout : un suivi à moitié lancé empêcherait aussi de se situer en touchant la carte.
    if (!('geolocation' in navigator)) return setMessage('Pas de GPS sur cet appareil.');
    preparerSon();
    if (options.current.voix) preparerVoix();
    const detecter = creerDetecteur(() => options.current.seuilM);
    const distances = cumul(rando.ligne);
    setActif(true);
    setTouche(null);
    setMessage('Recherche du GPS…');
    void ecrireValeur('enMarche', { rando: rando.id, date: Date.now() } satisfies EnMarche).catch(noterDans('suivi en marche'));
    dernier.current.utile = dernier.current.marque = Date.now();
    dernier.current.prevenu = false;
    const lancer = () => suivrePosition(
      (r) => {
        setMessage('');
        setReleve(r);
        if (r.precision <= 100) {
          dernier.current.utile = Date.now();
          dernier.current.prevenu = false;
        }
        const { ecart: e, d: auPlusPres } = projeter(rando.ligne, r.position);
        setEcart(e);
        const but = positionA(rando.ligne, auPlusPres);
        // Plus près que l'erreur du GPS, la direction serait un hasard.
        setProche(e > Math.max(15, r.precision) ? { position: but, cap: azimutVers(r.position, but) } : null);
        const etat = detecter(e, r.precision);
        setHors(etat.hors);
        if (etat.hors && (etat.alerte || (e > etat.seuil && r.date - dernier.current.alerte > RAPPEL_MS))) {
          dernier.current.alerte = r.date;
          alerter(options.current);
        }
        // Loin du tracé ou relevé imprécis : on garde le dernier avancement connu.
        const situe = e < 300 && r.precision <= 100;
        if (situe) avancer(situer(rando.ligne, distances, r.position, dernier.current.d).d);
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
    stop.current = lancer();
    relancer.current = () => {
      stop.current?.();
      stop.current = lancer();
    };
  }, [rando, arreter, avancer]);
  demarrerRef.current = demarrer;

  useEffect(() => {
    if (!actif) return;
    let ronde = Date.now();
    let relance = ronde;
    const minuterie = setInterval(() => {
      const maintenant = Date.now();
      const endormie = maintenant - ronde > 4 * RONDE_MS;
      ronde = maintenant;
      if (endormie) {
        // La page dormait, écran éteint : ce silence n'est pas une perte de signal, mais le GPS peut s'être figé.
        dernier.current.utile = relance = maintenant;
        return relancer.current();
      }
      if (maintenant - dernier.current.utile < SILENCE_MS) return;
      if (!dernier.current.prevenu) {
        dernier.current.prevenu = true;
        alerter(options.current);
        if (options.current.voix) dire('Plus de signal GPS. Le tracé n’est plus surveillé.', true);
      }
      if (maintenant - relance < SILENCE_MS) return;
      relance = maintenant;
      relancer.current();
    }, RONDE_MS);
    return () => clearInterval(minuterie);
  }, [actif]);

  const activerAlertes = useCallback(() => {
    preparerSon();
    if (options.current.voix) preparerVoix();
    setRepris(false);
  }, []);

  useEcranAllume(actif);

  const situerA = useCallback(
    (p: Position) => {
      if (!rando || stop.current) return;
      setTouche({ position: p, date: Date.now() });
      // Sur un aller-retour, le dernier avancement dit de quel passage il s'agit ; loin du tracé, il ne change pas.
      const { d: x, ecart: e } = situer(rando.ligne, cumul(rando.ligne), p, dernier.current.d);
      if (e < TOUCHER_M) avancer(x);
    },
    [rando, avancer],
  );

  const recommencer = useCallback(async () => {
    if (!rando) return;
    arreter();
    setTouche(null);
    await effacerSuivi(rando.id);
    dernier.current = { d: null, enregistre: -Infinity, journal: null, alerte: 0, utile: 0, marque: 0, prevenu: false };
    setD(0);
    setMarchee([]);
  }, [rando, arreter]);

  return { actif, repris, activerAlertes, tracePerdue, touche, releve, ecart, proche: proche?.position ?? null, cap: proche?.cap ?? null, marchee, hors, message, d, demarrer, arreter, situerA, recommencer };
}
