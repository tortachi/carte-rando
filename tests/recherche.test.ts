import { afterEach, describe, expect, it, vi } from 'vitest';
import { CALQUES_PAR_DEFAUT, lireChoix } from '../src/lib/calques';
import { demanderTuile } from '../src/lib/demander';
import { relaisEspagnol } from '../src/lib/espagne';
import { IGN } from '../src/lib/fonds';
import { chercherPartout, normaliser } from '../src/lib/recherche';
import { cleTuile } from '../src/lib/tiles';

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
const json = (x: unknown) => ({ ok: true, json: async () => x });
const osm = [
  { id: 3, ref: 'GR 10F', name: 'GR 10F', group: 'NAT' }, { id: 2, ref: 'GR 107.1', name: 'Variante', group: 'NAT' },
  { id: 7, ref: '107', name: 'ALW - 107', group: 'LOC' }, { id: 1, ref: 'GR 107', name: 'Chemin des Bonshommes', group: 'INT' },
];
const seul = [{ id: 6, ref: '107', name: 'ALW - 107', group: 'LOC' }, { id: 4, ref: '107', name: 'Chemin des Bonshommes - France', group: 'NAT', itinerary: ['Portella Blanca', 'Foix'] }, { id: 5, ref: '107', name: 'Sentiero', group: 'LOC' }];
const monde = [{ id: 8, ref: '107', name: 'Velika Previja - Bolj', group: 'NAT' }];
const reseau = (panneIgn = false) => vi.fn(async (url: string) => {
  if (url.includes('geopf')) return panneIgn ? { ok: false, status: 500 } : json({ features: [] });
  return json({ results: /query=GR/.test(url) ? osm : /query=Chemin/.test(url) ? seul : monde });
});

describe('recherche', () => {
  it('comprend les façons d’écrire un GR', () => {
    expect(['gr107', 'GR®107', 'gr n° 107', 'GR-107', ' grp  5 ', 'Tour du GR20 nord', 'Grand tour 2'].map(normaliser)).toEqual(['GR 107', 'GR 107', 'GR 107', 'GR 107', 'GRP 5', 'Tour du GR 20 nord', 'Grand tour 2']);
  });
  it('met le GR demandé en tête, avec sa partie française, et écarte les voisins', async () => {
    vi.stubGlobal('fetch', reseau());
    const { resultats } = await chercherPartout('gr107');
    expect(resultats.map((r) => r.id)).toEqual(['1', '4', '2']);
    expect(resultats[0]!.nom).toBe('GR 107 · Chemin des Bonshommes');
    expect(resultats[1]!.detail).toContain('Portella Blanca → Foix');
  });
  it('range le GR français complet, ses sections dans l’ordre, puis l’étranger', async () => {
    const fr = 'osmc_NAT_empty_white-upper_red-lower_00310030_black';
    const es = 'osmc_NAT_white_red-lower_00310030_black';
    const gr10 = [
      { id: 1, ref: 'GR 10', name: 'Etapa 05: Cueva Santa', group: 'NAT', symbol_id: es }, { id: 2, ref: 'GR 10', name: 'De Valencia a Lisboa', group: 'NAT', symbol_id: es },
      { id: 3, ref: 'GR 10', name: 'La traversée des Pyrénées - sec.10', group: 'NAT', symbol_id: fr }, { id: 4, ref: 'GR 10', name: 'La traversée des Pyrénées - sec.2', group: 'NAT', symbol_id: fr },
      { id: 5, ref: 'GR 10', name: 'La traversée des Pyrénées', group: 'NAT', symbol_id: fr }, { id: 6, ref: 'GR 10', name: 'Vosges', group: 'NAT', symbol_id: 'osmc_NAT_white_red-rectangle' },
      { id: 9, ref: 'GR 10', name: 'La traversée des Pyrénées 01, Hendaye', group: 'NAT', symbol_id: fr }, { id: 7, name: 'Grön (10 km)', group: 'LOC' }, { id: 8, ref: 'GR 10F', name: 'GR 10F', group: 'NAT', symbol_id: fr },
    ];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => json(url.includes('geopf') ? { features: [] } : { results: gr10 })));
    const { resultats } = await chercherPartout('gr10');
    expect(resultats.map((r) => r.id)).toEqual(['5', '9', '6', '4', '3', '8', '2', '1']);
    expect(resultats.map((r) => r.etranger)).toEqual([false, false, false, false, false, false, true, true]);
  });
  it('donne ce qu’une seule base répond, en le disant', async () => {
    vi.stubGlobal('fetch', reseau(true));
    expect(await chercherPartout('GR 107')).toMatchObject({ enPanne: ['IGN'], resultats: { length: 3 } });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('hors ligne')));
    await expect(chercherPartout('GR 107')).rejects.toThrow();
  });
});

describe('carte au-delà de la frontière', () => {
  const baga = cleTuile(IGN.url, { z: 14, x: 8280, y: 6085 });
  it('propose l’image espagnole, seulement en péninsule Ibérique et pour le plan', () => {
    expect(relaisEspagnol(baga)).toContain('TILEMATRIX=14&TILECOL=8280&TILEROW=6085');
    expect(relaisEspagnol(cleTuile(IGN.url, { z: 14, x: 8500, y: 5800 }))).toBeNull(); // Alpes
    expect(relaisEspagnol(relaisEspagnol(baga)!)).toBeNull();
  });
  it('la télécharge à la place de l’image manquante', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn(async (url: string) => (url.includes('ign.es') ? { ok: true, status: 200, headers: new Headers({ 'content-type': 'image/jpeg' }), blob: async () => new Blob(['es']) } : { ok: false, status: 404, headers: new Headers() }));
    vi.stubGlobal('fetch', fetch);
    const r = demanderTuile(baga);
    await vi.runAllTimersAsync();
    expect((await r).statut).toBe('ok');
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});

it('relit un choix de calques abîmé ou ancien', () => {
  expect(lireChoix(undefined)).toEqual(CALQUES_PAR_DEFAUT);
  expect(lireChoix({ fond: 'disparu', actifs: { zones: false, vue: 'oui' } })).toEqual({ fond: 'plan', actifs: { ...CALQUES_PAR_DEFAUT.actifs, zones: false } });
});
