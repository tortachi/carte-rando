import { readFileSync } from 'node:fs';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { trierAvalanche, trierVigilance } from '../scripts/bulletins';
import Alertes from '../src/components/Alertes';
import { avisAlertes } from '../src/lib/avisDuJour';
import { fenetre, lireBulletins, risqueDuJour, saisonFeux, saisonNeige, territoiresDe, vigilanceEntre, type Territoires } from '../src/lib/bulletins';
import { passagesDans } from '../src/lib/sources/estives';
import type { Position, Randonnee } from '../src/types';

const H = 3_600_000;
const T = Date.parse('2027-01-10T15:00:00Z');
const iso = (t: number) => new Date(t).toISOString();
const DEPARTEMENTS = [...Array.from({ length: 95 }, (_, i) => String(i + 1).padStart(2, '0')).filter((d) => d !== '20'), '2A', '2B'];
const carte = (alertes: Record<string, [string, number, [number, number, number][]][]>) => ({ product: { update_time: iso(T), periods: [{
  begin_validity_time: iso(T), end_validity_time: iso(T + 32 * H),
  timelaps: { domain_ids: [...new Set([...DEPARTEMENTS, ...Object.keys(alertes)])].map((domain_id) => ({ domain_id, phenomenon_items: (alertes[domain_id] ?? [['1', 1, []]]).map(([phenomenon_id, c, h]) => ({ phenomenon_id, phenomenon_max_color_id: c, timelaps_items: h.map(([a, b, color_id]) => ({ begin_time: iso(T + a * H), end_time: iso(T + b * H), color_id })) })) })) },
}] } });
const xml = (r: string, tete = '') => `<?xml version="1.0"?><BULLETINS_NEIGE_AVALANCHE ID="6" MASSIF="Haute-Tarentaise" DATEVALIDITE="2027-01-11T18:00:00" DATEDIFFUSION="2027-01-10T16:20:00" ${tete}><RISQUE ${r}/><RESUME><![CDATA[Plaques ventées.]]></RESUME></BULLETINS_NEIGE_AVALANCHE>`;
const fichier = (v: ReturnType<typeof carte>, avalanche = {}) => lireBulletins(JSON.parse(JSON.stringify({ format: 'bulletins', version: 1, vigilance: trierVigilance(v), avalanche })));
const savoie: Territoires = { departements: [{ id: '73', nom: 'Savoie', formes: [] }], massifs: [{ id: '6', nom: 'Haute-Tarentaise', chaine: 'Alpes du Nord', formes: [] }] };
const rando = (depart?: string) => ({ ...(depart ? { depart } : {}), nuits: [], ligne: [[6.9, 45.45], [6.95, 45.46]] }) as unknown as Randonnee;

describe('vigilance', () => {
  it('garde la couleur la plus forte pendant la rando, et réunit le littoral à son département', () => {
    const b = fichier(carte({ 73: [['3', 3, [[0, 6, 1], [6, 10, 3], [10, 32, 2]]]], '2A10': [['9', 3, [[0, 32, 3]]]] }));
    expect(vigilanceEntre(b, savoie.departements, T, T + 32 * H)![0]!.alertes[0]).toMatchObject({ phenomene: '3', couleur: 3 });
    expect(vigilanceEntre(b, savoie.departements, T + 12 * H, T + 32 * H)![0]!.alertes[0]!.couleur).toBe(2);
    expect(vigilanceEntre(b, savoie.departements, T, T + 5 * H)).toEqual([]);
    expect(b.vigilance!.periodes[0]!.departements.get('2A')![0]!.couleur).toBe(3);
  });
  it('sans carte pour ce moment, ne dit pas « rien à signaler »', () => {
    const b = fichier(carte({}));
    expect(vigilanceEntre(b, savoie.departements, T + 40 * H, T + 50 * H)).toBeNull();
    expect(vigilanceEntre(null, savoie.departements, T, T + H)).toBeNull();
  });
  it('refuse une carte où des départements manquent, et un fichier abîmé', () => {
    const c = carte({});
    c.product.periods[0]!.timelaps.domain_ids.length = 50;
    expect(() => trierVigilance(c)).toThrow(/incomplète/);
    expect(() => lireBulletins({ format: 'bulletins', version: 1, vigilance: { emis: 'hier', periodes: [] } })).toThrow();
  });
});

describe('avalanche', () => {
  it('lit les deux niveaux, l’altitude et l’heure de Paris', () => {
    const [id, b] = trierAvalanche(xml('RISQUE1="2" ALTITUDE="2200" RISQUE2="3" RISQUEMAXI="3" RISQUEMAXIJ2="4" DATE_RISQUE_J2="2027-01-12T00:00:00"'));
    expect(id).toBe('6');
    expect(b).toMatchObject({ risque: 3, bas: 2, haut: 3, altitude: 2200, emis: '2027-01-10T15:20:00.000Z', resume: 'Plaques ventées.', suite: { jour: '2027-01-12', risque: 4 } });
    expect(() => trierAvalanche(xml('RISQUE1="" RISQUEMAXI=""'))).toThrow(/sans degré/);
  });
  it('un bulletin périmé ne vaut plus que par sa tendance, le jour annoncé', () => {
    const [id, b] = trierAvalanche(xml('RISQUE1="2" RISQUEMAXI="2" RISQUEMAXIJ2="4" DATE_RISQUE_J2="2027-01-12T00:00:00"'));
    const lu = fichier(carte({}), { [id]: b });
    expect(risqueDuJour(lu, '6', T + H)).toMatchObject({ risque: 2, bulletin: {} });
    const tendance = risqueDuJour(lu, '6', Date.parse('2027-01-12T09:00:00Z'))!;
    expect([tendance.risque, tendance.bulletin]).toEqual([4, undefined]);
    expect(risqueDuJour(lu, '6', Date.parse('2027-01-13T09:00:00Z'))).toBeUndefined();
  });
});

describe('prêt à partir', () => {
  const avis = (r: Randonnee, b: Parameters<typeof avisAlertes>[2]['bulletins'], t = T + H) => avisAlertes(r, r.depart ?? '2027-01-10', { bulletins: b, territoires: savoie }, t);
  it('bloque sur l’orange, avertit sans carte, se tait pour un départ lointain', () => {
    expect(avis(rando(), fichier(carte({ 73: [['3', 3, [[0, 32, 3]]]] })))[0]).toMatchObject({ id: 'vigilance', etat: 'manque', texte: 'Savoie : 🟠 orages (orange).' });
    expect(avis(rando(), null).map((a) => a.etat)).toEqual(['attention', 'attention']);
    expect(avis(rando('2027-01-20'), null)).toEqual([]);
    expect(avis(rando('2027-01-02'), null)).toEqual([]);
  });
  it('une carte ancienne n’est jamais « en ordre »', () => {
    const b = fichier(carte({}));
    expect(avis(rando(), b)[0]!.etat).toBe('bon');
    expect(avis(rando(), b, T + 20 * H)[0]).toMatchObject({ etat: 'attention' });
  });
  it('rappelle les fermetures de massifs l’été, dans le Sud', () => {
    const t = Date.parse('2027-07-10T08:00:00Z');
    const lu = avisAlertes(rando('2027-07-20'), '2027-07-20', { bulletins: null, territoires: { departements: [{ id: '13', nom: 'Bouches-du-Rhône', formes: [] }], massifs: [] } }, t);
    expect(lu.map((a) => a.id)).toEqual(['incendie']);
    expect([saisonFeux('2027-05-10'), saisonNeige('2027-06-10'), saisonNeige('2026-12-10')]).toEqual([false, false, true]);
  });
  it('une rando finie n’a plus de moment à surveiller', () => expect(fenetre('2027-01-02', '2027-01-03', T)).toBeNull());
});

it('trouve le département et le massif de Tignes', async () => {
  const t = await territoiresDe([[6.9, 45.46], [6.93, 45.47]]);
  expect(t.departements.map((d) => d.id)).toEqual(['73']);
  expect(t.massifs.map((m) => m.nom)).toEqual(['Haute-Tarentaise']);
  expect((await territoiresDe([[2.35, 48.85], [2.36, 48.86]])).massifs).toEqual([]);
});

it('affiche la situation, et dit quand rien n’est lu', () => {
  const props = { rando: rando(), dernier: '2027-01-10', maintenant: T + H };
  const { rerender } = render(<Alertes {...props} alertes={{ bulletins: null, territoires: savoie, etat: 'echec', lire: async () => {} }} />);
  expect(screen.getByText(/Pas de carte valable/)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Réessayer' })).toBeTruthy();
  const [id, b] = trierAvalanche(xml('RISQUE1="4" RISQUEMAXI="4"'));
  rerender(<Alertes {...props} alertes={{ bulletins: fichier(carte({ 73: [['8', 4, [[0, 32, 4]]]] }), { [id]: b }), territoires: savoie, etat: '', lire: async () => {} }} />);
  expect(screen.getByText('Savoie : 🔴 avalanches (rouge)')).toBeTruthy();
  expect(screen.getByText(/4 sur 5 \(fort\)/)).toBeTruthy();
});

it('réunit les parcelles voisines d’un même alpage', () => {
  const carre = (x: number): Position[][] => [[[x, 0], [x + 0.01, 0], [x + 0.01, 0.01], [x, 0.01], [x, 0]]];
  const points: Position[] = Array.from({ length: 41 }, (_, i) => [i * 0.001, 0.005]);
  const d = points.map((_, i) => i * 111);
  expect(passagesDans(points, d, [carre(0.0005), carre(0.0125), carre(0.0295)])).toEqual([{ de: 111, a: 2442 }, { de: 3330, a: 4329 }]);
});

it('le collecteur publie là où l’appli lit', () => {
  expect(readFileSync('.github/workflows/bulletins.yml', 'utf8')).toContain('refs/heads/bulletins');
  expect(readFileSync('vite.config.ts', 'utf8')).toContain('https://raw.githubusercontent.com/tortachi/carte-rando/bulletins/');
});
