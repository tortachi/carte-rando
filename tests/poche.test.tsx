import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import ModePoche, { APPUI_LONG_MS, DELAI_SORTIE_MS } from '../src/components/ModePoche';
import type { Suivi } from '../src/hooks/useSuivi';

const suivi: Suivi = { actif: true, releve: null, ecart: 0, proche: null, cap: null, marchee: [], hors: false, message: '', d: 0, demarrer: vi.fn(), arreter: vi.fn(), situerA: vi.fn(), recommencer: vi.fn() };
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('ne se ferme qu’au relâchement d’un appui long', () => {
  vi.useFakeTimers();
  const sortir = vi.fn();
  render(<ModePoche suivi={suivi} but={{ nom: 'Refuge', metres: 3000, heures: 1 }} surSortir={sortir} />);
  const bouton = screen.getByRole('button', { name: 'Maintenir pour sortir' });
  fireEvent.pointerDown(bouton);
  act(() => vi.advanceTimersByTime(APPUI_LONG_MS - 100));
  fireEvent.pointerUp(bouton);
  act(() => vi.advanceTimersByTime(APPUI_LONG_MS));
  expect(sortir).not.toHaveBeenCalled();
  fireEvent.pointerDown(bouton);
  act(() => vi.advanceTimersByTime(APPUI_LONG_MS * 2));
  // Doigt encore posé : l'écran noir reste, sinon le relâchement toucherait ce qui est dessous.
  expect(sortir).not.toHaveBeenCalled();
  expect(bouton.textContent).toBe('Relâchez pour sortir');
  fireEvent.pointerUp(bouton);
  fireEvent.pointerLeave(bouton);
  act(() => vi.advanceTimersByTime(DELAI_SORTIE_MS));
  expect(sortir).toHaveBeenCalledTimes(1);
});

it('montre la sortie de tracé sur l’écran noir', () => {
  render(<ModePoche suivi={{ ...suivi, hors: true, ecart: 120 }} but={{ nom: 'Refuge', metres: 3000, heures: 1 }} surSortir={vi.fn()} />);
  expect(screen.getByRole('status').textContent).toContain('Hors du tracé : 120 m');
});
