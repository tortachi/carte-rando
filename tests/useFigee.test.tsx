import { renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { useFigee } from '../src/hooks/useFigee';
import type { Randonnee } from '../src/types';

const rando = (id: string): Randonnee => ({ id, nom: id, creeLe: 0, ligne: [[6, 45], [6, 45.1]], profil: [], pois: [], nuits: [], manques: [] });

it('le tracé garde sa référence quand la rando est relue, et change avec la rando', () => {
  const [a, b] = [rando('a'), rando('b')];
  const { result, rerender } = renderHook(({ r }) => useFigee(r), { initialProps: { r: a as Randonnee | null } });
  rerender({ r: rando('a') });
  expect(result.current?.ligne).toBe(a.ligne);
  rerender({ r: b });
  expect(result.current).toBe(b);
  rerender({ r: null });
  expect(result.current).toBeNull();
});
