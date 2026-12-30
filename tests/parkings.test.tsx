import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import Voiture from '../src/components/Voiture';
import { trierParkings } from '../src/lib/sources/parkings';
import type { Element } from '../src/lib/sources/overpass';
import type { Randonnee } from '../src/types';

const parc = (id: number, lon: number, tags: Record<string, string> = {}): Element => ({ type: 'node', id, lon, lat: 45, tags: { amenity: 'parking', ...tags } });
afterEach(cleanup);

it('garde les parkings ouverts à tous, le plus proche d’abord', () => {
  const l = trierParkings([
    parc(1, 6.01, { name: 'Les Prés', capacity: '40', fee: 'yes', maxstay: '2 days' }), parc(2, 6.002, { fee: 'no' }), parc(3, 6.0022),
    parc(4, 6.001, { access: 'customers' }), parc(5, 6.001, { parking: 'street_side' }), parc(6, 6.1), parc(7, 6.004, { capacity: 'beaucoup' }),
  ], [6, 45]);
  expect(l.map((p) => p.id)).toEqual(['osm-node-2', 'osm-node-7', 'osm-node-1']);
  expect(l[0]).toMatchObject({ nom: 'Parking', payant: false });
  expect(l[1]).not.toHaveProperty('payant');
  expect(l[2]).toMatchObject({ places: 40, payant: true, limite: '2 days' });
});
it('dit comment retrouver sa voiture, sauf sur une boucle', () => {
  const rando: Randonnee = { id: 'r', nom: '', creeLe: 0, ligne: [[6, 45], [6.5, 45]], profil: [], pois: [], nuits: ['a'], manques: [], parkings: { depart: trierParkings([parc(1, 6.001, { maxstay: '2 days' })], [6, 45]), arrivee: [] } };
  const { rerender } = render(<Voiture rando={rando} etat="" surLire={vi.fn()} />);
  expect(screen.getByText('Aucun parking connu à moins de 1,5 km.')).toBeTruthy();
  expect(screen.getByText(/Durée limitée : 2 jours/)).toBeTruthy();
  const url = new URL(screen.getByText<HTMLAnchorElement>('Revenir après la rando').href);
  expect([url.searchParams.get('origin'), url.searchParams.get('destination'), url.searchParams.get('travelmode')]).toEqual(['45.00000,6.50000', '45.00000,6.00100', 'transit']);
  rerender(<Voiture rando={{ ...rando, ligne: [[6, 45], [6.5, 45], [6, 45]] }} etat="" surLire={vi.fn()} />);
  expect(screen.queryByText('Retrouver sa voiture')).toBeNull();
});
