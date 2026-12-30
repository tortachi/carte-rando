// État du tracé en cours : points touchés, calculs l'un après l'autre, annulation, brouillon gardé sur le téléphone.
import { noter, noterDans } from '../lib/erreurs';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ecrireValeur, lireValeur } from '../lib/db';
import { ajouter, allerRetour, appliquerVariante, DESSIN_VIDE, deplacer, grandDetour, ligneDe, PasDeChemin, retirer, SUR_PARCOURS_M, type Brouillon, type Chemin, type Dessin, type Variante } from '../lib/dessin';
import { profilIgn } from '../lib/elevation';
import { positionA, projeter } from '../lib/geo';
import { cheminAPied } from '../lib/sources/transports';
import { formaterDistance } from '../lib/temps';
import type { PointProfil, Position, Trace } from '../types';

const CLE = 'dessin';
const MAX_ENTRE_POINTS = 30_000;
/** Doigt posé près du parcours, au premier point d'une variante. */
const PREMIER_M = 400;

export type { Brouillon };

export interface EtatDessin {
  actif: boolean;
  base: Trace | null;
  dessin: Dessin;
  ligne: Position[];
  variante: Variante | null;
  /** Hors chemin : les prochains points sont reliés en ligne droite. */
  droit: boolean;
  occupe: boolean;
  message: string;
  peutAnnuler: boolean;
  setDroit: (v: boolean) => void;
  commencer: (base: Trace | null) => void;
  /** Rouvre le brouillon et rend son dernier point ; rien s'il n'y en a pas. */
  reprendre: () => Promise<Position | null>;
  toucher: (p: Position) => void;
  bouger: (i: number, p: Position) => void;
  enlever: (i: number) => void;
  boucler: () => void;
  revenir: () => void;
  annuler: () => void;
  fermer: (oublier: boolean) => void;
}

const chemin: Chemin = async (de, a) => (await cheminAPied(de, a, MAX_ENTRE_POINTS, Infinity))?.ligne;

export function useDessin(): EtatDessin {
  const [actif, setActif] = useState(false);
  const [base, setBase] = useState<Trace | null>(null);
  const [dessin, setDessin] = useState(DESSIN_VIDE);
  const [passe, setPasse] = useState<Dessin[]>([]);
  const [droit, setDroit] = useState(false);
  const [enCours, setEnCours] = useState(0);
  const [message, setMessage] = useState('');
  // Les calculs lisent l'état le plus récent, pas celui du rendu où le doigt s'est posé.
  const vivant = useRef(dessin);
  const file = useRef(Promise.resolve());
  const seance = useRef(0);
  const droitRef = useRef(droit);
  droitRef.current = droit;

  const poser = useCallback((d: Dessin) => {
    vivant.current = d;
    setDessin(d);
  }, []);

  const faire = useCallback((action: (d: Dessin) => Promise<Dessin> | Dessin) => {
    const ici = seance.current;
    setEnCours((n) => n + 1);
    file.current = file.current.then(async () => {
      try {
        if (ici !== seance.current) return;
        const avant = vivant.current;
        const apres = await action(avant);
        if (ici !== seance.current || apres === avant) return;
        setPasse((p) => [...p.slice(-49), avant]);
        poser(apres);
        const g = grandDetour(avant, apres);
        setMessage(g ? `Grand détour : ${formaterDistance(g.chemin)} de chemin pour ${formaterDistance(g.vol)} à vol d’oiseau. Touchez « Annuler » si ce n’est pas voulu.` : '');
      } catch (e) {
        if (ici !== seance.current) return;
        // Nouvel objet : le repère déplacé revient à sa place.
        poser({ ...vivant.current, points: vivant.current.points.slice() });
        setMessage(
          e instanceof PasDeChemin ? e.depart ? 'Le point précédent est à plus de 300 m d’un chemin : faites-le glisser vers un sentier, ou cochez « Hors chemin ».' : 'Pas de chemin à pied connu jusque-là. Touchez plus près d’un sentier, ou cochez « Hors chemin ».'
            : navigator.onLine ? 'Le calcul du chemin n’a pas répondu. Touchez à nouveau.' : 'Pas de réseau : seul le tracé « Hors chemin » marche.',
        );
      } finally {
        setEnCours((n) => n - 1);
      }
    });
  }, [poser]);

  // Relief de chaque tronçon, demandé une seule fois ; sans réponse, la distance suffit.
  const profils = useRef(new WeakMap<Position[], PointProfil[] | null>());
  useEffect(() => {
    if (!actif) return;
    // Lu pendant un autre calcul, ou avant une annulation : le relief connu se remet sans rien redemander.
    const completer = () => {
      const troncons = vivant.current.troncons.map((t) => {
        const profil = t.profil ? null : profils.current.get(t.ligne);
        return profil ? { ...t, profil } : t;
      });
      if (troncons.some((t, i) => t !== vivant.current.troncons[i])) poser({ ...vivant.current, troncons });
    };
    completer();
    for (const { ligne: l, profil } of vivant.current.troncons) {
      if (profil || profils.current.has(l)) continue;
      profils.current.set(l, null);
      void profilIgn(l).catch((e) => (noter('relief du tracé', e), [])).then((lu) => {
        profils.current.set(l, lu);
        completer();
      });
    }
  }, [dessin, actif, poser]);

  useEffect(() => {
    if (!actif || !dessin.points.length) return;
    const attente = setTimeout(() => void ecrireValeur(CLE, { base, dessin } satisfies Brouillon).catch(noterDans('garder le tracé')), 400);
    return () => clearTimeout(attente);
  }, [actif, base, dessin]);

  const ouvrir = useCallback((b: Trace | null, d: Dessin) => {
    seance.current++;
    setBase(b);
    poser(d);
    setPasse([]);
    setDroit(false);
    setMessage('');
    setActif(true);
  }, [poser]);

  const ligneBase = base?.morceaux[0];
  const ligne = useMemo(() => ligneDe(dessin), [dessin]);
  const variante = useMemo(() => (ligneBase ? appliquerVariante(ligneBase, dessin) : null), [ligneBase, dessin]);

  /** Sur le parcours d'origine : un point touché tout près s'y pose exactement. */
  const accrocher = useCallback((p: Position, marge: number): Position | null => {
    if (!ligneBase) return p;
    const { d, ecart } = projeter(ligneBase, p);
    return ecart <= marge ? positionA(ligneBase, d) : null;
  }, [ligneBase]);

  return {
    actif, base, dessin, ligne, variante, droit, occupe: enCours > 0, message, peutAnnuler: passe.length > 0, setDroit,
    commencer: useCallback((b: Trace | null) => ouvrir(b, DESSIN_VIDE), [ouvrir]),
    reprendre: useCallback(async () => {
      const b = await lireValeur<Brouillon>(CLE).catch((e) => (noter('reprendre le tracé', e), undefined));
      if (!b?.dessin?.points?.length) return null;
      ouvrir(b.base, b.dessin);
      return b.dessin.points.at(-1)!;
    }, [ouvrir]),
    toucher: useCallback((p: Position) => faire((d) => {
      if (!d.points.length) {
        const debut = accrocher(p, PREMIER_M);
        if (debut) return ajouter(d, debut, false, chemin);
        setMessage('Touchez d’abord le parcours, à l’endroit où le quitter.');
        return d;
      }
      return ajouter(d, accrocher(p, SUR_PARCOURS_M) ?? p, droitRef.current, chemin);
    }), [faire, accrocher]),
    bouger: useCallback((i: number, p: Position) => faire((d) => deplacer(d, i, accrocher(p, SUR_PARCOURS_M) ?? p, chemin)), [faire, accrocher]),
    enlever: useCallback((i: number) => faire((d) => retirer(d, i, chemin)), [faire]),
    boucler: useCallback(() => faire((d) => ajouter(d, d.points[0]!, droitRef.current, chemin)), [faire]),
    revenir: useCallback(() => faire(allerRetour), [faire]),
    annuler: useCallback(() => {
      const avant = passe.at(-1);
      if (!avant) return;
      setPasse(passe.slice(0, -1));
      poser(avant);
      setMessage('');
    }, [passe, poser]),
    fermer: useCallback((oublier: boolean) => {
      seance.current++;
      setActif(false);
      if (oublier || vivant.current.points.length) void ecrireValeur(CLE, oublier ? null : ({ base, dessin: vivant.current } satisfies Brouillon)).catch(noterDans('garder le tracé'));
    }, [base]),
  };
}
