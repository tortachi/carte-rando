import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../js/geo.js';

const a = [6.9, 45.45], b = [6.91, 45.45], c = [6.92, 45.45];

test('distance connue : un degré de latitude fait environ 111 km', () => {
  assert.ok(Math.abs(g.distance([0, 45], [0, 46]) - 111195) < 100);
});
test('assembler retourne les tronçons à l’envers et ne comble pas les trous', () => {
  assert.deepEqual(g.assembler([[b, a], [b, c]]), [[a, b, c]]);
  assert.equal(g.assembler([[a, b], [[7.5, 45], [7.6, 45]]]).length, 2);
});
test('projeter et extrait', () => {
  const ligne = [a, b, c], d = g.cumul(ligne);
  const p = g.projeter(ligne, d, [6.91, 45.451]);
  assert.ok(Math.abs(p.ecart - 111) < 3 && Math.abs(p.km - d[1]) < 5);
  assert.ok(Math.abs(g.cumul(g.extrait(ligne, 100, 900)).at(-1) - 800) < 2);
});
test('le couloir de tuiles contient chaque point du tracé', () => {
  const t = new Set(g.tuilesCouloir([a, c], [15], 600));
  for (const p of g.echantillonner([a, c], 20)) assert.ok(t.has(`15/${g.tuile(p, 15).join('/')}`));
});
test('dénivelé filtré et étapes', () => {
  assert.deepEqual(g.denivele([100, 103, 100, 200, 150]), { plus: 100, moins: 50 });
  const e = g.etapes(10000, [{ km: 4000 }], [{ km: 0, alt: 0 }, { km: 4000, alt: 400 }, { km: 10000, alt: 100 }]);
  assert.deepEqual(e.map(x => [x.metres, x.plus, x.moins]), [[4000, 400, 0], [6000, 0, 300]]);
});
test('GPX échappe le nom', () => {
  assert.match(g.gpx('A<B', [[a, b]]), /<name>A&lt;B<\/name>/);
});

test('temps restant : montée, allure et profil absent', () => {
  const profil = [{ km: 0, alt: 1000 }, { km: 4000, alt: 1400 }];
  const t = g.trajet(profil, 0, 4000);
  assert.deepEqual([t.plus, t.moins, t.heures], [400, 0, 1.5]);
  assert.equal(g.trajet(profil, 2000, 4000).plus, 200);
  assert.equal(g.trajet(profil, 0, 4000, 2).heures, 3);
  assert.equal(g.trajet([], 0, 4000).connu, false);
});
test('aller-retour : la position suit le bon passage', () => {
  const ligne = [a, b, c, b, a], d = g.cumul(ligne);
  assert.ok(g.situer(ligne, d, b).km < d[2]);
  assert.ok(g.situer(ligne, d, b, d[2] + 200).km > d[2]);
});
test('coucher du soleil à Tignes au solstice d’été : vers 19 h 30 UTC', () => {
  const s = g.coucher([6.9, 45.47], new Date(2027, 5, 21, 12));
  assert.ok(Math.abs(s.getUTCHours() + s.getUTCMinutes() / 60 - 19.4) < 0.4, s.toISOString());
});
