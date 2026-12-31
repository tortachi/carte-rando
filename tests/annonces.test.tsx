import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAnnonces } from '../src/hooks/useAnnonces';
import type { Suivi } from '../src/hooks/useSuivi';
import { aDire, annoncesPrevues, direDuree } from '../src/lib/annonces';
import { etapesDe } from '../src/lib/etapes';
import { longueur } from '../src/lib/geo';
import { REGLAGES_PAR_DEFAUT, type Randonnee, type Reglages } from '../src/types';

const rando: Randonnee = {
  id: 'r', nom: 'Essai', creeLe: 0, ligne: [[6.9, 45.45], [7.0, 45.45]], manques: [], nuits: ['n'], depart: '2026-12-31',
  profil: [{ d: 0, alt: 1000 }, { d: 1000, alt: 1000 }, { d: 3000, alt: 1300 }, { d: 7800, alt: 1000 }],
  pois: [
    { id: 'n', nom: 'Refuge du col', type: 'refuge', detail: '', position: [6.96, 45.45], d: 5000, ecart: 10 },
    { id: 'e', nom: 'Source', type: 'eau', detail: '', position: [6.92, 45.45], d: 1500, ecart: 10 },
    { id: 'f', nom: 'Fontaine', type: 'eau', detail: '', position: [6.95, 45.45], d: 4000, ecart: 10 },
  ],
  lieux: [
    { id: 'v', nom: 'Belvédère', categorie: 'vue', nature: 'Point de vue', position: [6.94, 45.45], d: 3500, ecart: 200 },
    { id: 'c', nom: 'Petite chapelle', categorie: 'patrimoine', nature: 'Chapelle', position: [6.94, 45.45], d: 3600, ecart: 20 },
  ],
};
// Une fontaine plus loin : la source n'est pas la dernière avant longtemps.
const total = longueur(rando.ligne);
const prevues = annoncesPrevues(rando, total, REGLAGES_PAR_DEFAUT);
const texte = (id: string) => prevues.find((a) => a.id === id)?.texte;

describe('annonces prévues', () => {
  it('prévient au bon endroit, avec des mots faciles à entendre', () => {
    expect(texte('n-2000')).toBe('Refuge du col, votre étape de ce soir, dans 2 kilomètres, environ 40 minutes.');
    expect(prevues.find((a) => a.id === 'n-300')?.d).toBe(4700);
    expect(texte('eau-1500-200')).toBe('Point d’eau dans 200 mètres : Source.');
    expect(texte('montee-0')).toBe('Début de montée : 300 mètres de dénivelé, environ une heure 25 minutes.');
    expect(texte('v-150')).toBe('Point de vue : Belvédère, à 200 mètres du chemin.');
    const lac = { ...rando.pois[1]!, nom: "Point d'eau Lac Vert" };
    expect(annoncesPrevues({ ...rando, pois: [lac, rando.pois[2]!] }, total, REGLAGES_PAR_DEFAUT).find((a) => a.id === 'eau-1500-200')?.texte).toBe('Point d’eau dans 200 mètres : Lac Vert.');
    expect(texte('c-150')).toBeUndefined();
    expect(direDuree(2)).toBe('2 heures');
  });
  it('dit une seule fois, et rien de ce qui a été sauté', () => {
    expect(aDire(prevues, 1290, 1310, new Set()).map((a) => a.id)).toEqual(['eau-1500-200']);
    expect(aDire(prevues, 1290, 1310, new Set(['eau-1500-200']))).toEqual([]);
    expect(aDire(prevues, 0, 5000, new Set())).toEqual([]);
  });
});

describe('voix pendant la marche', () => {
  const dits: string[] = [];
  beforeEach(() => {
    dits.length = 0;
    vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(public text: string) {} });
    vi.stubGlobal('speechSynthesis', { getVoices: () => [], cancel: vi.fn(), speak: (u: { text: string }) => dits.push(u.text) });
  });
  afterEach(() => vi.unstubAllGlobals());
  const etat = (d: number, plus: Partial<Suivi> = {}) =>
    ({ actif: true, hors: false, ecart: 5, cap: null, d, releve: { position: [0, 0], precision: 5, date: d, recu: d }, ...plus }) as unknown as Suivi;
  const marcher = (reglages: Reglages, etats: Suivi[]) => {
    const { rerender, unmount } = renderHook(({ s }) => useAnnonces(rando, total, s, reglages), { initialProps: { s: etats[0]! } });
    etats.slice(1).forEach((s) => rerender({ s }));
    unmount();
  };
  const parcours = [etat(1290), etat(1310), etat(1295), etat(1312), etat(1320, { hors: true, ecart: 82 }), etat(1330)];
  it('annonce l’eau une fois, la sortie puis le retour sur le tracé', () => {
    marcher({ ...REGLAGES_PAR_DEFAUT, voix: true }, parcours);
    expect(dits).toEqual(['Point d’eau dans 200 mètres : Source.', 'Attention, vous quittez le tracé. Il est à 82 mètres.', 'Vous êtes de retour sur le tracé.']);
  });
  it('se tait quand la voix est désactivée', () => {
    marcher(REGLAGES_PAR_DEFAUT, parcours);
    expect(dits).toEqual([]);
  });
});

it('découpe les journées aux nuits choisies', () => {
  expect(etapesDe(rando, REGLAGES_PAR_DEFAUT).map((e) => [e.nom, e.date, Math.round(e.de), Math.round(e.a)])).toEqual([
    ['Refuge du col', '2026-12-31', 0, 5000], ['Arrivée', '2027-01-01', 5000, Math.round(total)],
  ]);
});
