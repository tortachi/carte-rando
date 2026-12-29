import { describe, expect, it } from 'vitest';
import { instantA } from '../src/lib/dates';
import { massifDe, MASSIFS } from '../src/lib/massifs';
import { direChangements, fusionner, peutRevoir, perimes } from '../src/lib/ravitaillement';
import { ajouter, encoreLa, pageNote, signaler, texteNote } from '../src/lib/signalements';
import { fuseauDe, ignPossible, loinDeFrance } from '../src/lib/territoires';
import type { Commerce } from '../src/types';

const c = (n: number, d: number, plus: Partial<Commerce> = {}): Commerce => ({ id: `osm-node-${n}`, nom: `C${n}`, type: 'courses', nature: 'épicerie', position: [1.5, 42.9], d, ecart: 0, ...plus });

describe('signaler', () => {
  it('écrit un texte public sans rien sur l’auteur, avec le lien de la fiche', () => {
    const s = signaler(c(12, 0), 'horaires', '  Fermé le lundi ', '2026-12-29');
    expect(texteNote(s)).toBe('C12 (épicerie) : horaires faux.\nFermé le lundi\nConstaté sur place le mar. 29 déc. 2026.\nhttps://www.openstreetmap.org/node/12');
    expect(pageNote(s)).toBe('https://www.openstreetmap.org/note/new#map=19/42.900000/1.500000');
  });
  it('garde un seul avis par commerce, et n’envoie plus vers un commerce fermé', () => {
    const l = ajouter(ajouter([], signaler(c(1, 0), 'horaires', '', '2026-12-28')), signaler(c(1, 0), 'ferme', '', '2026-12-29'));
    expect(l).toHaveLength(1);
    expect(encoreLa([c(1, 0), c(2, 5)], l).map((x) => x.id)).toEqual(['osm-node-2']);
    expect(encoreLa([c(1, 0)], ajouter([], signaler(c(1, 0), 'horaires', '', '2026-12-28')))).toHaveLength(1);
  });
});

describe('revérifier un village', () => {
  it('ne remplace que la portion relue, et dit ce qui change', () => {
    const avant = [c(1, 1000), c(2, 5000), c(3, 5200), c(4, 9000)];
    const lus = [c(3, 5200, { horaires: 'Mo-Fr 08:00-12:00' }), c(5, 5300)];
    const apres = fusionner(avant, lus, 4500, 5700, 42);
    expect(apres.map((x) => [x.nom, x.verifieLe])).toEqual([['C1', undefined], ['C3', 42], ['C5', 42], ['C4', undefined]]);
    expect(direChangements([c(2, 5000), c(3, 5200)], lus)).toBe('Nouveau : C5. Disparu : C2. Modifié : C3.');
    expect(direChangements([c(3, 5200, { majLe: '2020-01-01' })], [c(3, 5200)])).toBe('✓ Rien n’a changé.');
  });
  it('limite les demandes : un jour par village, un mois pour le parcours', () => {
    const j = 86_400_000;
    expect([peutRevoir(10 * j, 10.5 * j), peutRevoir(10 * j, 11.1 * j)]).toEqual([false, true]);
    expect([perimes(undefined), perimes(10 * j, 30 * j), perimes(10 * j, 41 * j)]).toEqual([true, false, true]);
  });
});

describe('massifs et territoires', () => {
  it('reconnaît les noms courants, fautes comprises', () => {
    for (const [saisie, nom] of [['belledone', 'Belledonne'], ['écrin', 'Écrins'], ['les Écrins', 'Écrins'], ['Massif du Vercors', 'Vercors'], ['Morvans', 'Morvan'], ['l’île de Skye', 'Île de Skye'], ['La Réunion', 'La Réunion'], ['Belle-Île-en-Mer', 'Belle-Île-en-Mer'], ['Tour du Morvan', 'Morvan']])
      expect(massifDe(saisie!)?.nom, saisie).toBe(nom);
    expect(massifDe('GR 107')).toBeUndefined();
    expect(MASSIFS).toHaveLength(8);
  });
  it('sait où l’IGN a des données et quelle heure il est', () => {
    expect([ignPossible([55.5, -21.1]), ignPossible([-6.2, 57.3]), loinDeFrance([[-6.2, 57.3], [-6, 57.2]])]).toEqual([true, false, true]);
    expect([fuseauDe([55.5, -21.1]), fuseauDe([-6.2, 57.3]), fuseauDe([140, 35])]).toEqual(['Indian/Reunion', 'Europe/London', undefined]);
    expect(instantA('2026-12-29', '08:00', 'Indian/Reunion').toISOString()).toBe('2026-12-29T04:00:00.000Z');
    expect(instantA('2026-07-01', '08:00', 'Europe/Paris').toISOString()).toBe('2026-07-01T06:00:00.000Z');
  });
});
