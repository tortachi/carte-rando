import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import Comparer from '../src/components/Comparer';
import { comparer, partCommune } from '../src/lib/comparer';
import { REGLAGES_PAR_DEFAUT as r, type Lieu, type Position, type Randonnee, type Transport } from '../src/types';

const P = (km: number, nord = 0): Position => [6 + km / 78.63, 45 + nord / 111.195];
const eau = (d: number): Lieu => ({ id: `e${d}`, nom: 'Source', categorie: 'eau', nature: 'source', position: P(d / 1000), d, ecart: 0 });
const gare = (pied: number): Transport => ({ id: `g${pied}`, nom: 'Gare', type: 'train', position: P(0), d: 0, ecart: 0, depart: { vol: pied, pied } });
const rando = (id: string, km: number, x: Partial<Randonnee> = {}): Randonnee => ({
  id, nom: id, creeLe: Number(id.slice(1)), ligne: Array.from({ length: km * 10 + 1 }, (_, i) => P(i / 10)), profil: [{ d: 0, alt: 500 }, { d: km * 1000, alt: 900 }], pois: [], nuits: [], manques: [], ...x,
});
const ligne = (a: Randonnee, b: Randonnee, titre: string) => comparer(a, b, { ...r, tente: true }).find((l) => l.titre.startsWith(titre))!;

it('compare ce qui est connu, et ne conclut rien de ce qui ne l’est pas', () => {
  const a = rando('r1', 10, { lieux: [eau(5000)], commerces: [], gares: [gare(800)] });
  const b = rando('r2', 20, { lieux: [eau(2000)], gares: [] });
  expect(ligne(a, b, 'Distance')).toEqual({ titre: 'Distance', textes: ['10,0 km', '20 km'] });
  expect(ligne(a, b, 'Plus long sans point')).toMatchObject({ textes: ['5,0 km', '18 km'], mieux: 0 });
  expect(ligne(a, b, 'Plus long sans épicerie')).toEqual({ titre: 'Plus long sans épicerie connue', textes: ['10,0 km', 'pas encore lu'] });
  expect(ligne(a, b, 'Gare au départ')).toMatchObject({ textes: ['Gare, 0,8 km à pied', 'aucune à moins de 45 km'], mieux: 0 });
  expect(ligne(a, b, 'Terrain raide').textes).toEqual(['pas encore lu', 'pas encore lu']);
  expect(ligne(a, b, 'Tente').textes[0]).toBe('pas encore lu');
});
it('ne dit pas « aucune pente » quand le relief est incomplet', () => {
  const a = rando('r1', 10, { pentes: { passages: [], couverture: 0.5 } });
  expect(ligne(a, rando('r2', 10, { pentes: { passages: [], couverture: 1 } }), 'Terrain raide').textes).toEqual(['pas encore lu', 'aucun repéré']);
  expect(ligne(rando('r1', 10, { profil: [] }), a, 'Montée').textes[0]).toBe('pas encore lu');
});
it('mesure le chemin en commun', () => {
  const [a, b] = [rando('r1', 10), rando('r2', 5)];
  expect(partCommune(a, b)).toBeCloseTo(0.5, 1);
  expect(partCommune(b, a)).toBe(1);
});
it('choisit la variante et son original, et prévient la carte', () => {
  const [o, x, v] = [rando('r1', 10, { nom: 'GR 5 (10 km)' }), rando('r2', 5, { nom: 'Autre (5 km)' }), rando('r3', 12, { nom: 'GR 5 (variante) (12 km)' })];
  const carte = vi.fn();
  const { container, unmount } = render(<Comparer randos={[o, x, v]} reglages={r} surComparer={carte} />);
  expect(carte).not.toHaveBeenCalled();
  const d = container.querySelector('details')!;
  d.open = true;
  fireEvent(d, new Event('toggle'));
  expect(carte).toHaveBeenLastCalledWith([v, o]);
  fireEvent.change(screen.getByLabelText('Seconde'), { target: { value: 'r3' } });
  expect(screen.getByText(/deux randos différentes/)).toBeTruthy();
  expect(carte).toHaveBeenLastCalledWith(null);
  unmount();
});
