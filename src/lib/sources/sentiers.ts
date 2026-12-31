// Difficulté des sentiers, câbles, échelles et gués d'OpenStreetMap (ODbL), remis sur le parcours.
import type { Delicat, Difficulte, Position } from '../../types';
import { positionA } from '../geo';
import { creerPassages, ECART_M, suivreVoies } from '../surLigne';
import { creerProche } from './bdtopo';
import { interrogerOverpass, type Element } from './overpass';

const MIN_M: Record<Delicat['type'], number> = { sentier: 80, flou: 150, via: 20, cable: 0, echelle: 0, gue: 0, ferme: 30 };

const NIVEAU: Record<string, number> = {
  strolling: 1, hiking: 1, mountain_hiking: 2, demanding_mountain_hiking: 3, alpine_hiking: 4, demanding_alpine_hiking: 5, difficult_alpine_hiking: 6,
};
const oui = (v: string | undefined): boolean => v !== undefined && v !== 'no';

export const criteresSentiers = (cadre: string): string[] => [
  ...['sac_scale', 'ladder', 'rungs', 'safety_rope', 'assisted_trail', 'via_ferrata_scale', 'ford'].map((cle) => `way[highway][${cle}](${cadre});`),
  `way[highway~"^(via_ferrata|ladder)$"](${cadre});`,
  `way[highway][trail_visibility~"^(bad|horrible|no)$"](${cadre});`,
  `node[ford](${cadre});`,
  // Interdits à pied, ou en travaux ; « private » est trop souvent mis à tort sur des sentiers ouverts.
  `way[highway~"^(path|footway|track|steps|bridleway)$"][foot=no](${cadre});`,
  `way[highway~"^(path|footway|track|steps|bridleway)$"][access=no](${cadre});`,
  `way[highway=construction][construction~"^(path|footway|track|steps)$"](${cadre});`,
];

/** Plusieurs valeurs possibles, « hiking;mountain_hiking » : la plus difficile. */
export const niveauDe = (t: Record<string, string>): number => Math.max(0, ...(t.sac_scale ?? '').split(';').map((v) => NIVEAU[v.trim()] ?? 0));

/** Interdit à pied, ou en travaux. `foot` l'emporte sur `access`. */
const ferme = (t: Record<string, string>): boolean =>
  /^(path|footway|track|steps|bridleway)$/.test(t.highway ?? '') ? t.foot === 'no' || (t.access === 'no' && (t.foot === undefined || t.foot === 'private')) : t.highway === 'construction';

export function typesDe(t: Record<string, string>): Delicat['type'][] {
  return [
    ...(t.highway === 'via_ferrata' ? ['via' as const] : oui(t.safety_rope) || oui(t.assisted_trail) || oui(t.via_ferrata_scale) ? ['cable' as const] : []),
    ...(t.highway === 'ladder' || oui(t.ladder) || oui(t.rungs) ? ['echelle' as const] : []),
    ...(oui(t.ford) ? ['gue' as const] : []),
    ...(ferme(t) ? ['ferme' as const] : []),
    ...(/^(bad|horrible|no)$/.test(t.trail_visibility ?? '') ? ['flou' as const] : []),
  ];
}

export function trierSentiers(elements: Element[], ligne: Position[]): Difficulte {
  const voies = elements.flatMap((e) => {
    const t = e.tags ?? {};
    const valeur = { niveau: niveauDe(t), types: typesDe(t) };
    if (!e.geometry || (!valeur.niveau && !valeur.types.length)) return [];
    return [{ points: e.geometry.flatMap((p): Position[] => (p ? [[p.lon, p.lat]] : [])), valeur }];
  });
  const metres = [0, 0, 0, 0, 0, 0];
  const { noter: ajouter, passages } = creerPassages<Delicat>();
  const noter = (type: Delicat['type'], niveau: number, d: number) =>
    ajouter(`${type}${niveau}`, d, () => ({ type, de: d, a: d, position: positionA(ligne, d), ...(niveau ? { niveau } : {}) }));
  suivreVoies(ligne, voies, (d, pas, tries) => {
    // Un seul sentier est suivi : le plus proche qui dise sa difficulté.
    const niveau = tries.find((s) => s.niveau)?.niveau ?? 0;
    if (niveau) metres[niveau - 1]! += pas;
    if (niveau >= 3) noter('sentier', niveau, d);
    // Un équipement compte dès qu'il est là, même si un autre sentier passe plus près.
    for (const type of new Set(tries.flatMap((s) => s.types))) noter(type, 0, d);
  });

  // Gués dessinés d'un simple point.
  const proche = creerProche(ligne, ECART_M);
  for (const e of elements) {
    if (e.type !== 'node' || !oui(e.tags?.ford) || e.lat === undefined || e.lon === undefined) continue;
    const ici = proche([e.lon, e.lat]);
    if (ici && !passages.some((p) => p.type === 'gue' && Math.abs(p.de - ici.d) < 50)) passages.push({ type: 'gue', de: ici.d, a: ici.d, position: [e.lon, e.lat] });
  }
  return {
    passages: passages.filter((p) => p.a - p.de >= MIN_M[p.type]).map((p) => ({ ...p, de: Math.round(p.de), a: Math.round(p.a) })).sort((a, b) => a.de - b.de),
    metres: metres.map(Math.round),
  };
}

export const difficulteLeLong = async (ligne: Position[]): Promise<Difficulte> =>
  trierSentiers(await interrogerOverpass(ligne, 50, criteresSentiers, undefined, 'geom'), ligne);
