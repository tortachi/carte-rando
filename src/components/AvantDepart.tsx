// « Prêt à partir ? » : ce qui manque d'abord, chaque point avec le bouton qui le règle.
import Icone from './Icone';
import { noterDans } from '../lib/erreurs';
import { useEffect, useMemo, useState } from 'react';
import { allerA } from './Partie';
import { aujourdHui } from '../lib/dates';
import { lireValeur } from '../lib/db';
import type { EtatBulletins } from '../hooks/useBulletins';
import { controler, type Action, type Etat, type Point, type Telephone } from '../lib/pret';
import type { Passe } from '../lib/effort';
import { compterSac } from '../lib/sac';
import { exporterSauvegarde } from '../lib/sauvegarde';
import type { Randonnee, Reglages } from '../types';

const BOUTONS: Record<Action, string> = {
  cartes: 'Télécharger', actualiser: 'Actualiser', sauvegarder: 'Sauvegarder', gps: 'Essayer le GPS',
  nuits: 'Voir mes nuits', jour: 'Choisir le jour', etapes: 'Voir mes étapes', acces: 'Voir les gares', sac: 'Ouvrir mon sac', lieux: 'Voir les points d’eau', reservations: 'Voir mes réservations', vigilance: 'Voir où', argent: 'Voir le détail', difficulte: 'Voir les passages', alertes: 'Voir les alertes',
};
const SIGNES: Record<Etat, string> = { manque: '❌', attention: '⚠️', bon: '✅', attente: '⏳' };
const LUS: Record<Etat, string> = { manque: 'À régler', attention: 'À vérifier', bon: 'En ordre', attente: 'En cours' };

/** Partie de l'écran à montrer ; les points d'eau sont rangés parmi les lieux. */
const versPartie = (a: Action) => allerA(a === 'jour' ? 'prep-etapes' : a === 'lieux' ? (document.getElementById('lieux-eau') ? 'lieux-eau' : 'prep-lieux') : `prep-${a}`);

interface Props {
  rando: Randonnee;
  reglages: Reglages;
  alertes: EtatBulletins;
  /** Journées déjà marchées, pour juger les étapes. */
  passe?: Passe;
  manquantes: number | null;
  tropGrand: boolean;
  /** Résultat du dernier téléchargement ou de la dernière lecture. */
  message: string;
  /** Un téléchargement ou une lecture est déjà lancé. */
  occupe: boolean;
  surCartes: () => void;
  surActualiser: () => void;
}

export default function AvantDepart({ rando, reglages, alertes: { bulletins, territoires }, passe = null, manquantes, tropGrand, message, occupe, surCartes, surActualiser }: Props) {
  const [tel, setTel] = useState<Omit<Telephone, 'manquantes' | 'tropGrand'>>({});
  const [etat, setEtat] = useState('');
  const [sauve, setSauve] = useState(false);

  useEffect(() => {
    let abandonne = false;
    const noter = (t: Partial<Telephone>) => !abandonne && setTel((avant) => ({ ...avant, ...t }));
    const relire = () => {
      void lireValeur<number>('sauvegarde').then((d) => noter({ sauvegarde: d ?? null })).catch(noterDans('date de sauvegarde'));
      // L'iPhone répond parfois « à demander » même après un oui : un essai réussi, lui, est gardé.
      void navigator.permissions?.query({ name: 'geolocation' }).then(({ state }) =>
        !abandonne && setTel((avant) => (avant.position === 'granted' && state === 'prompt' ? avant : { ...avant, position: state }))).catch(() => {});
      if (import.meta.env.PROD) void navigator.serviceWorker?.getRegistration().then((r) => noter({ horsLigne: Boolean(r?.active) })).catch(() => {});
    };
    relire();
    document.addEventListener('visibilitychange', relire);
    return () => {
      abandonne = true;
      document.removeEventListener('visibilitychange', relire);
    };
  }, []);

  const jour = aujourdHui();
  const points = useMemo(() => controler(rando, reglages, { ...tel, manquantes, tropGrand }, compterSac(rando, reglages), jour, Date.now(), { bulletins, territoires }, passe), [passe, rando, reglages, tel, manquantes, tropGrand, jour, bulletins, territoires]);

  function essayerGps() {
    setEtat('Recherche du GPS…');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { setTel((t) => ({ ...t, position: 'granted' })); setEtat(`✓ GPS trouvé, précision ${Math.round(coords.accuracy)} m.`); },
      (e) => {
        if (e.code === e.PERMISSION_DENIED) setTel((t) => ({ ...t, position: 'denied' }));
        setEtat(e.code === e.PERMISSION_DENIED ? '' : 'Pas de position : réessayez dehors, loin des murs.');
      },
      { enableHighAccuracy: true, timeout: 30_000 },
    );
  }

  async function sauvegarder() {
    setSauve(true);
    setEtat('Préparation de la sauvegarde…');
    try {
      const { quand, texte } = await exporterSauvegarde();
      setTel((t) => ({ ...t, sauvegarde: quand }));
      setEtat(texte);
    } catch (e) {
      noterDans('sauvegarde avant départ')(e);
      setEtat('Sauvegarde impossible.');
    }
    setSauve(false);
  }

  const agir = (a: Action) => (a === 'cartes' ? surCartes() : a === 'actualiser' ? surActualiser() : a === 'sauvegarder' ? void sauvegarder() : a === 'gps' ? essayerGps() : versPartie(a));
  const combien = (e: Etat) => points.filter((p) => p.etat === e).length;
  const [manque, attention] = [combien('manque'), combien('attention')];
  const bilan = [manque && `${manque} à régler`, attention && `${attention} à vérifier`].filter(Boolean).join(', ') || (combien('attente') ? 'vérification…' : 'tout est en ordre');
  const ligne = (p: Point) => (
    <li key={p.id}>
      <span aria-hidden="true">{SIGNES[p.etat]}</span>
      <span><strong><span className="masque">{LUS[p.etat]} : </span>{p.titre}</strong><small>{p.texte}</small></span>
      {p.action && p.etat !== 'bon' && (
        <button type="button" className="btn" aria-label={`${BOUTONS[p.action]} : ${p.titre}`} disabled={(occupe && (p.action === 'cartes' || p.action === 'actualiser')) || (sauve && p.action === 'sauvegarder')} onClick={() => agir(p.action!)}>{BOUTONS[p.action]}</button>
      )}
    </li>
  );

  return (
    <details className="fiche avant">
      <summary><Icone nom="boussole" /><span>Prêt à partir ? {bilan}</span></summary>
      <ul className="liste">
        {(['manque', 'attention', 'attente', 'bon'] as const).flatMap((e) => points.filter((p) => p.etat === e).map(ligne))}
      </ul>
      {occupe ? <p className="note">Lecture ou téléchargement en cours…</p> : message && <p>{message}</p>}
      {etat && <p role="status">{etat}</p>}
      <p className="note">L’appli ne voit pas tout : confirmez l’état des sentiers.</p>
      <button type="button" className="btn" onClick={() => allerA('prep-prevenir')}>Prévenir un proche</button>
    </details>
  );
}
