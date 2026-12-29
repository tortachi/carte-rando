import { describe, expect, it } from 'vitest';
import { annoncesPrevues } from '../src/lib/annonces';
import { cumul, echantillonner } from '../src/lib/geo';
import { ecrirePartage, lirePartage } from '../src/lib/partage';
import { direRegles, reglesDe, titreZone } from '../src/lib/reglementation';
import { dedans, versZone } from '../src/lib/sources/zones';
import type { Position, Randonnee, Zone } from '../src/types';

const carre = (x0: number, x1: number, y0 = 45, y1 = 45.1): Position[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
const ligne: Position[] = [[6.9, 45.05], [7, 45.05]];
const points = echantillonner(ligne, 25);
const d = cumul(points);
const entite = (id: string, coordinates: Position[][][], x = {}) => ({ properties: { id_mnhn: id, nom_site: 'Vanoise', modif_adm: '2015-04-27Z', ...x }, geometry: { type: 'MultiPolygon', coordinates } });

describe('zones', () => {
  it('tient compte des trous', () => {
    const f = [carre(0, 10, 0, 10), carre(4, 6, 4, 6)];
    expect([dedans([2, 2], f), dedans([5, 5], f), dedans([11, 5], f)]).toEqual([true, false, false]);
  });
  it('donne chaque passage, et réunit ceux que sépare un écart minuscule', () => {
    // Deux morceaux à 80 m l'un de l'autre, puis un troisième bien plus loin.
    const z = versZone(entite('FR3300001', [[carre(6.92, 6.93)], [carre(6.931, 6.94)], [carre(6.97, 6.98)]]), 'parc', points, d)!;
    expect(z.passages.map((p) => [Math.round(p.de / 100), Math.round(p.a / 100)])).toEqual([[16, 31], [55, 63]]);
    expect(z).toMatchObject({ nom: 'Vanoise', type: 'parc', majLe: '2015-04-27' });
  });
  it('écarte l’aire d’adhésion et ce que le parcours ne traverse pas', () => {
    expect(versZone(entite('FR3400001', [[carre(6.9, 7)]]), 'parc', points, d)).toBeNull();
    expect(versZone(entite('FR3300001', [[carre(6.9, 7, 45.06)]]), 'parc', points, d)).toBeNull();
    expect(versZone(entite('FR3500001', [[carre(6.9, 7)]]), 'parc', points, d)!.type).toBe('integrale');
    expect(versZone(entite('FR2400208', [[carre(6.9, 7)]]), 'biologique', points, d)!.type).toBe('integrale');
    expect(versZone(entite('FR2300001', [[carre(6.9, 7)]]), 'biologique', points, d)!.type).toBe('biologique');
  });
});

describe('règles', () => {
  const zone = (id: string, type: Zone['type'], nom = 'X'): Zone => ({ id, nom, type, passages: [{ de: 0, a: 10, entree: [6.9, 45] }] });
  it('cite celles qui sont connues et renvoie à la page officielle sinon', () => {
    expect(direRegles(zone('FR3300001', 'parc')).join(' ')).toMatch(/Bivouac : interdit, sauf.*Chiens : interdits, même en laisse/);
    expect(direRegles(zone('FR3600136', 'reserve'))).toEqual([expect.stringContaining('à vérifier sur la page officielle')]);
    expect(direRegles(zone('FR3300009', 'parc'))[1]).toContain('Autres règles');
    expect(reglesDe(zone('FR3600136', 'reserve')).lien).toBe('https://inpn.mnhn.fr/espace/protege/FR3600136');
    expect(titreZone(zone('FR3500004', 'integrale', 'Réserve intégrale d’Arc'))).toBe('Réserve intégrale d’Arc');
  });
  it('sont annoncées avant l’entrée, une fois par zone', () => {
    const z = { ...zone('FR3300001', 'parc', 'Vanoise'), passages: [1000, 3000].map((de): Zone['passages'][0] => ({ de, a: de + 500, entree: [6.9, 45] })) };
    const r: Randonnee = { id: 'a', nom: 'a', creeLe: 0, ligne, profil: [], pois: [], nuits: [], manques: [], zones: [z] };
    expect(annoncesPrevues(r, 7800, { vitesseKmh: 3, monteeMh: 400 }).filter((a) => a.id.startsWith('FR'))).toEqual([
      { id: 'FR3300001-200', d: 800, texte: 'Dans 200 mètres, Cœur de parc national, Vanoise. Chiens : interdits, même en laisse.' },
    ]);
  });
  it('passent avec le partage, mais un identifiant falsifié est refusé', () => {
    const r = (id: string): Randonnee => ({ id: 'a', nom: 'a', creeLe: 0, ligne, profil: [], pois: [], nuits: [], manques: [], zones: [zone(id, 'reserve')] });
    expect(lirePartage(ecrirePartage(r('FR3600136'))).zones).toHaveLength(1);
    expect(() => lirePartage(ecrirePartage(r('../../piege')))).toThrow();
  });
});
