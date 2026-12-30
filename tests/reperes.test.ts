import { expect, it } from 'vitest';
import { aDire, annoncesPrevues } from '../src/lib/annonces';
import { ecrireGpx, lireGpx } from '../src/lib/gpx';
import { ecrirePartage, lireFiche, lirePartage } from '../src/lib/partage';
import { ajouterRepere, creerRepere, reperesDevant, reperesDuGpx, versGpx } from '../src/lib/reperes';
import { REGLAGES_PAR_DEFAUT, type Position, type Randonnee } from '../src/types';

const ligne: Position[] = [[6.8, 45.4], [6.85, 45.4], [6.9, 45.4]];
const bivouac = creerRepere(ligne, [6.85, 45.401], 'bivouac', '  Replat à l’abri ', 1000);
const danger = creerRepere(ligne, [6.82, 45.4], 'danger', '', 2000);
const reperes = ajouterRepere(ajouterRepere([], bivouac), danger);
const rando: Randonnee = { id: 'r', nom: 'Essai', creeLe: 1, ligne, profil: [], pois: [], nuits: [], manques: [], reperes };

it('se place sur le parcours et se range dans l’ordre de marche', () => {
  expect(reperes.map((r) => r.type)).toEqual(['danger', 'bivouac']);
  expect(bivouac.note).toBe('Replat à l’abri');
  expect(Math.round(bivouac.ecart)).toBeGreaterThan(100);
  expect(danger.note).toBeUndefined();
  expect(reperesDevant(rando, danger.d).map((r) => r.id)).toEqual([bivouac.id]);
});
it('reste personnel : absent d’une rando partagée, présent dans la sauvegarde', () => {
  const partage = ecrirePartage(rando);
  expect(partage).not.toContain('Replat');
  expect(lirePartage(partage).reperes).toBeUndefined();
  expect(lireFiche(JSON.parse(JSON.stringify(rando)), 'r').reperes).toEqual(reperes);
  expect(() => lireFiche({ ...JSON.parse(JSON.stringify(rando)), reperes: [{ ...danger, type: 'autre' }] }, 'r')).toThrow();
});
it('fait l’aller et retour par un GPX, sur la portion choisie', () => {
  const trace = lireGpx(ecrireGpx('x', [ligne], undefined, versGpx(reperes)), 'x');
  const relus = reperesDuGpx(ligne, trace.points!, 5);
  expect(relus.map((r) => [r.type, r.note])).toEqual([['danger', undefined], ['bivouac', 'Replat à l’abri']]);
  expect(new Set(relus.map((r) => r.id)).size).toBe(2);
  // Sens inverse : le premier devient le dernier.
  expect(reperesDuGpx([...ligne].reverse(), trace.points!).map((r) => r.type)).toEqual(['bivouac', 'danger']);
});
it('lit les points d’un autre logiciel, sans ceux d’une autre région', () => {
  const gpx = `<gpx><wpt lat="45.4" lon="6.81"><name>Parking &lt;A&gt;</name><sym>Flag</sym></wpt><wpt lat="48" lon="2"><name>Paris</name></wpt><wpt lat="x"/><trk><trkseg>${ligne.map(([lon, lat]) => `<trkpt lat="${lat}" lon="${lon}"/>`).join('')}</trkseg></trk></gpx>`;
  expect(reperesDuGpx(ligne, lireGpx(gpx, 'x').points!).map((r) => [r.type, r.note])).toEqual([['note', 'Parking <A>']]);
});
it('est annoncé 200 m avant, à la voix', () => {
  const annonces = annoncesPrevues(rando, 8000, REGLAGES_PAR_DEFAUT);
  expect(aDire(annonces, danger.d - 210, danger.d - 190, new Set()).map((a) => a.texte)).toEqual(['Votre repère dans 200 mètres : Danger.']);
  expect(aDire(annonces, bivouac.d - 210, bivouac.d - 190, new Set())[0]!.texte).toBe('Votre repère dans 200 mètres : Bon bivouac, Replat à l’abri, à 100 mètres du chemin.');
});
