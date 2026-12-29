import 'fake-indexeddb/auto';
import { cleanup, render, screen, within } from '@testing-library/react';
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
const suivi: Suivi = { actif: false, releve: null, ecart: null, hors: false, message: '', d: 0, demarrer: vi.fn(), arreter: vi.fn(), situerA: vi.fn(), recommencer: vi.fn() };
const afficher = (s: Partial<Suivi> = {}) =>
  render(<Navigation rando={rando} suivi={{ ...suivi, ...s }} reglages={REGLAGES_PAR_DEFAUT} surReglages={vi.fn()} surModifier={vi.fn()} suivre surRecentrer={vi.fn()} />);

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
  render(<Navigation rando={{ ...rando, cartes: false }} suivi={suivi} reglages={REGLAGES_PAR_DEFAUT} surReglages={vi.fn()} surModifier={vi.fn()} suivre surRecentrer={vi.fn()} />);
  screen.getByText(/Cartes hors ligne incomplètes/);
});
it('le jour de repos, dit que l’on dort ici et non au refuge suivant', () => {
  const r = { ...rando, nuits: ['1', '1', '2'], depart: ajouterJours(aujourdHui(), -1) };
  render(<Navigation rando={r} suivi={{ ...suivi, d: 3000 }} reglages={REGLAGES_PAR_DEFAUT} surReglages={vi.fn()} surModifier={vi.fn()} suivre surRecentrer={vi.fn()} />);
  within(screen.getByRole('region', { name: 'Ce soir ici' })).getByText('Jour de repos');
  expect(screen.queryByRole('region', { name: 'Ce soir' })).toBeNull();
});
