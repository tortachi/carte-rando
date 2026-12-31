import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import Navigation from '../src/components/Navigation';
import type { Suivi } from '../src/hooks/useSuivi';
import { ajouterJours, aujourdHui } from '../src/lib/dates';
import { REGLAGES_PAR_DEFAUT, type Randonnee } from '../src/types';

const rando: Randonnee = {
  id: 'r', nom: 'Essai', creeLe: 0, manques: [],
  ligne: [[6.9, 45.45], [7.0, 45.45]],
  profil: [],
  pois: [
    { id: '1', nom: 'Refuge du haut', type: 'refuge', detail: '', position: [6.93, 45.45], d: 3000, ecart: 10 },
    { id: '2', nom: 'Refuge du soir', type: 'refuge', detail: '', position: [6.96, 45.45], d: 6000, ecart: 10 },
  ],
  nuits: ['2'],
  cartes: true,
};
const suivi: Suivi = { actif: false, releve: null, ecart: null, proche: null, cap: null, marchee: [], hors: false, message: '', d: 0, demarrer: vi.fn(), arreter: vi.fn(), situerA: vi.fn(), recommencer: vi.fn() };
const afficher = (s: Partial<Suivi> = {}) =>
  render(<Navigation rando={rando} suivi={{ ...suivi, ...s }} reglages={REGLAGES_PAR_DEFAUT} surReglages={vi.fn()} surModifier={vi.fn()} suivre surRecentrer={vi.fn()} surPoser={vi.fn()} surCentrer={vi.fn()} />);

afterEach(cleanup);

it('donne le temps jusqu’au prochain refuge et à l’étape du soir', () => {
  afficher();
  within(screen.getByRole('region', { name: 'Prochain refuge' })).getByText('1 h 00');
  within(screen.getByRole('region', { name: 'Ce soir' })).getByText('2 h 00');
});
it('affiche l’alerte hors tracé', () => {
  afficher({ actif: true, hors: true, ecart: 82 });
  expect(screen.getByRole('alert').textContent).toContain('Hors du tracé : 82 m');
});
it('prévient quand les cartes ne sont pas toutes sur le téléphone', () => {
  render(<Navigation rando={{ ...rando, cartes: false }} suivi={suivi} reglages={REGLAGES_PAR_DEFAUT} surReglages={vi.fn()} surModifier={vi.fn()} suivre surRecentrer={vi.fn()} surPoser={vi.fn()} surCentrer={vi.fn()} />);
  screen.getByText(/Cartes hors ligne incomplètes/);
});
it('le jour de repos, dit que l’on dort ici et non au refuge suivant', () => {
  const r = { ...rando, nuits: ['1', '1', '2'], depart: ajouterJours(aujourdHui(), -1) };
  render(<Navigation rando={r} suivi={{ ...suivi, d: 3000 }} reglages={REGLAGES_PAR_DEFAUT} surReglages={vi.fn()} surModifier={vi.fn()} suivre surRecentrer={vi.fn()} surPoser={vi.fn()} surCentrer={vi.fn()} />);
  within(screen.getByRole('region', { name: 'Ce soir ici' })).getByText('Jour de repos');
  expect(screen.queryByRole('region', { name: 'Ce soir' })).toBeNull();
});
it('montre l’essentiel d’abord : le but du soir, les dangers, puis les secours', () => {
  const jours = [{ date: aujourdHui(), code: 95, tmin: 3, tmax: 14, pluie: 4, proba: 60, rafales: 70, orage: { de: 0, a: 24 } }];
  const r = { ...rando, lieux: [], meteo: { releveLe: Date.now(), points: [{ d: 1000, alt: 900, position: [6.91, 45.45] as [number, number], jours }] } };
  const { container } = render(<Navigation rando={r} suivi={{ ...suivi, actif: true }} reglages={REGLAGES_PAR_DEFAUT} surReglages={vi.fn()} surModifier={vi.fn()} suivre surRecentrer={vi.fn()} surPoser={vi.fn()} surCentrer={vi.fn()} />);
  expect([...container.querySelectorAll('.reperes button')].map((b) => b.textContent)).toEqual(['⛈️ 0 h – 24 h', '💨 70 km/h', '💧 Aucune connue']);
  const texte = container.textContent!;
  const ordre = ['Éteindre le GPS', 'Refuge du soir', '⛈️ 0 h', 'Secours et repli', 'Refuge du haut'].map((t) => texte.indexOf(t));
  expect(ordre).toEqual([...ordre].sort((a, b) => a - b));
  expect(ordre[0]).toBeGreaterThan(0);
});
it('le bouton SOS ouvre les secours, où le 112 vient en premier', () => {
  Element.prototype.scrollIntoView = vi.fn();
  const { container } = afficher();
  const secours = container.querySelector<HTMLDetailsElement>('details.secours')!;
  expect(secours.open).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: /SOS/ }));
  expect(secours.open).toBe(true);
  expect(document.activeElement).toBe(secours.querySelector('summary'));
  expect(secours.querySelector('a')!.getAttribute('href')).toBe('tel:112');
});
it('compte les pauses dans l’heure d’arrivée', () => {
  vi.useFakeTimers({ now: new Date(2027, 6, 1, 10, 0), toFake: ['Date'] });
  afficher();
  // 2 h de marche et une demi-heure de pause.
  expect(within(screen.getByRole('region', { name: 'Ce soir' })).getByText(/^arrivée vers/).textContent).toBe('arrivée vers 12:30');
  vi.useRealTimers();
});
it('sans date de départ, le soir au camp, ne renvoie pas vers la nuit suivante', () => {
  const r = { ...rando, nuits: ['1', '2'] };
  const voir = (heure: number) => {
    vi.useFakeTimers({ now: new Date(2027, 6, 1, heure, 0), toFake: ['Date'] });
    render(<Navigation rando={r} suivi={{ ...suivi, d: 3000 }} reglages={REGLAGES_PAR_DEFAUT} surReglages={vi.fn()} surModifier={vi.fn()} suivre surRecentrer={vi.fn()} surPoser={vi.fn()} surCentrer={vi.fn()} />);
    vi.useRealTimers();
  };
  voir(19);
  within(screen.getByRole('region', { name: 'Ce soir ici' })).getByText('Refuge du haut');
  cleanup();
  // Le matin, au même endroit, c'est bien la nuit suivante qui compte.
  voir(8);
  expect(screen.queryByRole('region', { name: 'Ce soir ici' })).toBeNull();
});
