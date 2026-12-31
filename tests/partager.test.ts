import { expect, it } from 'vitest';
import { pareils, reprendre } from '../src/lib/partager';

const rando = () => ({ id: 'a', nom: 'Tour', ligne: [[6.9, 45.4], [6.91, 45.41]], lieux: [{ nom: 'Source', d: 120 }] });

it('reprend les champs inchangés d’une rando relue, et remplace les autres', () => {
  const avant = rando();
  expect(reprendre(avant, rando())).toBe(avant);
  const relue = { ...rando(), lieux: [{ nom: 'Source', d: 121 }] };
  const r = reprendre(avant, relue)!;
  expect(r).toEqual(relue);
  expect(r).not.toBe(avant);
  expect(r.ligne).toBe(avant.ligne);
  expect(r.lieux).toBe(relue.lieux);
});

it('ne mélange pas deux randos, et voit un champ ajouté ou retiré', () => {
  const autre = { ...rando(), id: 'b' };
  expect(reprendre(rando(), autre)).toBe(autre);
  expect(reprendre(null, autre)).toBe(autre);
  expect(reprendre(rando(), null)).toBeNull();
  const { nom: _, ...sans } = rando();
  expect(reprendre<{ id: string }>(rando(), sans)).toEqual(sans);
  expect(reprendre<{ id: string }>(sans, rando())).toEqual(rando());
});

it('un contenu qu’on ne sait pas comparer est tenu pour changé', () => {
  expect(pareils({ a: undefined }, { b: undefined })).toBe(false);
  expect(pareils([1, 2], [1, 2, 3])).toBe(false);
  expect(pareils([], {})).toBe(false);
  expect(pareils(new Date(1), new Date(2))).toBe(false);
  expect(pareils(NaN, NaN)).toBe(true);
});
