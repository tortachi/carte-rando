// Parle pendant la marche : refuges, eau, montées, lieux à voir et sortie de tracé.
import { useEffect, useMemo, useRef } from 'react';
import type { Randonnee, Reglages } from '../types';
import { aDire, annoncesPrevues } from '../lib/annonces';
import { versOu } from '../lib/pentes';
import { dire, taire } from '../lib/voix';
import type { Suivi } from './useSuivi';

export function useAnnonces(rando: Randonnee, total: number, suivi: Suivi, reglages: Reglages): void {
  const { voix, vitesseKmh, monteeMh } = reglages;
  const annonces = useMemo(
    () => (voix ? annoncesPrevues(rando, total, { vitesseKmh, monteeMh }) : []),
    [voix, rando, total, vitesseKmh, monteeMh],
  );
  const dites = useRef(new Set<string>());
  /** Position de la dernière vérification ; null tant que le GPS n'a rien donné. */
  const avant = useRef<number | null>(null);
  const horsAvant = useRef(false);
  const parle = voix && suivi.actif;

  useEffect(() => {
    dites.current.clear();
  }, [rando.id]);

  useEffect(() => {
    if (!parle || !suivi.releve) {
      avant.current = null;
      return;
    }
    if (avant.current !== null) {
      for (const a of aDire(annonces, avant.current, suivi.d, dites.current)) {
        dites.current.add(a.id);
        if (!suivi.hors) dire(a.texte);
      }
    }
    avant.current = suivi.d;
  }, [parle, annonces, suivi.releve, suivi.d, suivi.hors]);

  useEffect(() => {
    if (parle && suivi.hors !== horsAvant.current)
      dire(suivi.hors ? `Attention, vous quittez le tracé. Il est à ${Math.round(suivi.ecart ?? 0)} mètres${suivi.cap === null ? '' : `, ${versOu(suivi.cap)}`}.` : 'Vous êtes de retour sur le tracé.', true);
    horsAvant.current = suivi.hors;
  }, [parle, suivi.hors, suivi.ecart, suivi.cap]);

  useEffect(() => {
    if (!parle) return;
    return taire;
  }, [parle]);
}
