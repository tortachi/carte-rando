import { expect, it } from 'vitest';
import { etapesDe } from '../src/lib/etapes';
import { longueur } from '../src/lib/geo';
import { REGLAGES_PAR_DEFAUT, type Randonnee } from '../src/types';

const rando: Randonnee = {
  id: 'r', nom: 'Essai', creeLe: 0, ligne: [[6.9, 45.45], [7.0, 45.45]], manques: [], nuits: ['n'], depart: '2026-12-31', profil: [],
  pois: [{ id: 'n', nom: 'Refuge du col', type: 'refuge', detail: '', position: [6.96, 45.45], d: 5000, ecart: 10 }],
};
it('découpe les journées aux nuits choisies', () => {
  expect(etapesDe(rando, REGLAGES_PAR_DEFAUT).map((e) => [e.nom, e.date, Math.round(e.de), Math.round(e.a)])).toEqual([
    ['Refuge du col', '2026-12-31', 0, 5000], ['Arrivée', '2027-01-01', 5000, Math.round(longueur(rando.ligne))],
  ]);
});
