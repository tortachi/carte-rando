import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useMiseAJour } from '../src/hooks/useMiseAJour';

function fauxServiceWorker(controller: object | null) {
  const sw = Object.assign(new EventTarget(), { controller, getRegistration: async () => undefined });
  vi.stubGlobal('navigator', { serviceWorker: sw });
  return () => act(() => void sw.dispatchEvent(new Event('controllerchange')));
}
afterEach(() => vi.unstubAllGlobals());

it('annonce le remplacement d’une version déjà installée', () => {
  const changer = fauxServiceWorker({});
  const { result } = renderHook(useMiseAJour);
  expect(result.current).toBe(false);
  changer();
  expect(result.current).toBe(true);
});
it('se tait à la première installation, mais annonce la suivante', () => {
  const changer = fauxServiceWorker(null);
  const { result } = renderHook(useMiseAJour);
  changer();
  expect(result.current).toBe(false);
  changer();
  expect(result.current).toBe(true);
});
