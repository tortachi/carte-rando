import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { journees, pageCarnet, positionALHeure } from '../src/lib/carnet';
import * as db from '../src/lib/db';
import { proposerNuits } from '../src/lib/etapes';
import { lireExif } from '../src/lib/exif';
import { ecrirePartage } from '../src/lib/partage';
import { plusLongSansEau } from '../src/lib/eau';
import { preparerSac } from '../src/lib/sac';
import { REGLAGES_PAR_DEFAUT, type MeteoJour, type PoiSurTrace, type Randonnee } from '../src/types';

const refuge = (id: string, km: number, detail: string): PoiSurTrace => ({ id, nom: id, type: 'refuge', detail, position: [6.95, 45.45], d: km * 1000, ecart: 0 });
const base: Randonnee = { id: 'r', nom: 'Tour <1>', creeLe: 0, ligne: [[6.9, 45.45], [7.1, 45.45]], profil: [{ d: 0, alt: 900 }, { d: 15_600, alt: 1200 }], pois: [], nuits: [], manques: [], depart: '2026-07-14' };
const jour = (date: string, x: Partial<MeteoJour>): MeteoJour => ({ date, code: 1, tmin: 8, tmax: 18, pluie: 0, proba: 0, rafales: 10, ...x });
const ids = (r: Randonnee) => preparerSac(r, REGLAGES_PAR_DEFAUT).rayons.flatMap((x) => x.affaires.map((a) => a.id));
const avecMeteo = (x: Partial<MeteoJour>): Randonnee => ({ ...base, meteo: { releveLe: 0, points: [{ d: 100, alt: 1000, position: [6.9, 45.45], jours: [jour('2026-07-14', x)] }] } });

describe('nuits', () => {
  const proposer = (pois: PoiSurTrace[], km: number) => proposerNuits([], pois, km * 1000, REGLAGES_PAR_DEFAUT).nuits;
  it('préfère un refuge gardé à une cabane mieux placée', () => {
    expect(proposer([refuge('cabane', 15, 'cabane non gardée · 2000 m'), refuge('gardé', 13, 'refuge gardé · 2100 m')], 30)).toEqual(['gardé']);
  });
  it('mais pas au prix d’une journée trop longue ou d’un jour de plus', () => {
    expect(proposer([refuge('cabane', 15, 'cabane non gardée'), refuge('gardé', 8, 'refuge gardé')], 30)).toEqual(['cabane']);
  });
});

describe('sac', () => {
  it('suit le type de nuit', () => {
    const r = (detail: string) => ids({ ...base, pois: [refuge('n', 8, detail)], nuits: ['n'] });
    expect(r('refuge gardé')).toEqual(expect.arrayContaining(['drap', 'reservations']));
    expect(r('refuge gardé')).not.toContain('couchage');
    expect(r('cabane non gardée')).toEqual(expect.arrayContaining(['couchage', 'rechaud']));
    expect(ids(base)).not.toContain('rechange');
  });
  it('suit la météo, et la saison quand elle manque', () => {
    expect(ids(avecMeteo({}))).not.toEqual(expect.arrayContaining(['housse']));
    expect(ids(avecMeteo({ pluie: 8 }))).toContain('housse');
    expect(ids(avecMeteo({ tmin: -3 }))).toContain('gants');
    expect(ids(avecMeteo({ code: 73 }))).toContain('avalanche');
    expect(ids({ ...base, depart: '2026-12-30', profil: [{ d: 0, alt: 1500 }, { d: 15_600, alt: 2400 }] })).toEqual(expect.arrayContaining(['gants', 'avalanche', 'crampons']));
    expect([preparerSac(base, REGLAGES_PAR_DEFAUT).meteoConnue, preparerSac(avecMeteo({}), REGLAGES_PAR_DEFAUT).meteoConnue]).toEqual([false, true]);
  });
  it('mesure le plus long trajet sans eau, et ne part pas avec le partage', () => {
    expect(plusLongSansEau({ ...base, pois: [{ ...refuge('e', 4, ''), type: 'eau' }, refuge('g', 13, 'refuge gardé')] }, 15_000, REGLAGES_PAR_DEFAUT)).toMatchObject({ de: 4000, a: 13_000 });
    expect(ecrirePartage({ ...base, sac: ['eau'], sacPerso: ['secret'] })).not.toMatch(/sac|secret/);
  });
});

/** JPEG minimal : en-tête EXIF gros-boutiste avec date et position. */
function jpeg(): ArrayBuffer {
  const v = new DataView(new ArrayBuffer(300));
  const T = 12;
  const u16 = (o: number, x: number) => v.setUint16(T + o, x);
  const u32 = (o: number, x: number) => v.setUint32(T + o, x);
  const texte = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(T + o + i, c.charCodeAt(0)));
  const entree = (o: number, tag: number, type: number, n: number, x: number) => (u16(o, tag), u16(o + 2, type), u32(o + 4, n), u32(o + 8, x));
  v.setUint16(0, 0xffd8); v.setUint16(2, 0xffe1); v.setUint16(4, 290); v.setUint32(6, 0x45786966);
  u16(0, 0x4d4d); u16(2, 42); u32(4, 8);
  u16(8, 2); entree(10, 0x8769, 4, 1, 40); entree(22, 0x8825, 4, 1, 80);
  u16(40, 1); entree(42, 0x9003, 2, 20, 60); texte(60, '2026:07:14 10:30:00');
  u16(80, 4); entree(82, 1, 2, 2, 0); texte(90, 'N'); entree(94, 2, 5, 3, 140); entree(106, 3, 2, 2, 0); texte(114, 'W'); entree(118, 4, 5, 3, 170);
  [[45, 1], [27, 1], [0, 1]].forEach(([a, b], i) => (u32(140 + i * 8, a!), u32(144 + i * 8, b!)));
  [[6, 1], [30, 1], [36, 2]].forEach(([a, b], i) => (u32(170 + i * 8, a!), u32(174 + i * 8, b!)));
  return v.buffer as ArrayBuffer;
}

describe('photos', () => {
  it('lit la date et la position, et supporte un fichier abîmé', () => {
    const r = lireExif(jpeg());
    expect(r.date).toBe(new Date(2026, 6, 14, 10, 30).getTime());
    expect(r.position![0]).toBeCloseTo(-6.505, 4);
    expect(r.position![1]).toBeCloseTo(45.45, 4);
    expect(lireExif(jpeg().slice(0, 60))).toEqual({});
    expect(lireExif(new ArrayBuffer(0))).toEqual({});
  });
  const p = (min: number, lon: number, d: number) => ({ rando: 'r', date: new Date(2026, 6, 14, 9, min).getTime(), position: [lon, 45.45] as [number, number], precision: 5, d });
  it('retrouve où l’on était d’après l’heure', () => {
    const points = [p(0, 6.9, 0), p(5, 6.905, 390)];
    expect(positionALHeure(points, points[1]!.date + 60_000)).toEqual([6.905, 45.45]);
    expect(positionALHeure(points, points[1]!.date + 3_600_000)).toBeUndefined();
  });
  it('résume la journée sans les pauses et produit une page sûre', () => {
    const points = [p(0, 6.9, 0), p(2, 6.901, 78), p(30, 6.9012, 94), p(32, 6.902, 156)];
    const [j] = journees(points, []);
    expect(j).toMatchObject({ date: '2026-07-14' });
    expect(j!.heures).toBeCloseTo(4 / 60, 5);
    expect(j!.metres).toBeCloseTo(156, -1);
    const html = pageCarnet(base, [j!], [{ id: '1', rando: 'r', date: points[0]!.date, legende: '<script>', position: [6.9, 45.45], adresse: 'data:image/jpeg;base64,x' }]);
    expect(html).toContain('Tour &lt;1&gt;');
    expect(html).not.toContain('<script>');
  });
  it('disparaissent avec leur rando, pas avec les autres', async () => {
    await db.enregistrerRandonnee(base);
    for (const rando of ['r', 'autre']) await db.enregistrerPhoto({ id: `p-${rando}`, rando, date: 1, legende: '', image: new Blob(['x']) });
    await db.supprimerRandonnee('r');
    expect([(await db.listerPhotos('r')).length, (await db.listerPhotos('autre')).length]).toEqual([0, 1]);
  });
});
