// Les itinéraires balisés autour du parcours (GR, PR, sentiers de club), gardés sur le téléphone : tracé, nom, couleur et signe.
import type { Position } from '../types';
import type { Element } from './sources/overpass';

export interface Itineraire {
  nom: string;
  /** « trait blanc et rouge », « triangle bleu » ; vide si inconnu. */
  signe: string;
  couleur: string;
  /** 0 : international, 3 : local. */
  rang: number;
}

/** Les tronçons que suivent exactement les mêmes itinéraires, dessinés et touchés ensemble. */
export interface GroupeBalise {
  /** Rangs dans `itineraires`, le plus important d'abord. */
  suivis: number[];
  /** Longitude et latitude de chaque point, en millionièmes de degré. */
  points: Int32Array;
  /** Rang du point qui suit le dernier de chaque tronçon. */
  fins: Uint32Array;
}
export interface BalisesGardees {
  itineraires: Itineraire[];
  groupes: GroupeBalise[];
}

/** Masculin, féminin, et une teinte lisible sur la carte : le jaune pur s'y perd. */
const COULEURS: Record<string, [m: string, f: string, teinte: string]> = {
  red: ['rouge', 'rouge', '#d7191c'], blue: ['bleu', 'bleue', '#1f5fd0'], green: ['vert', 'verte', '#14803c'], yellow: ['jaune', 'jaune', '#c98a00'],
  orange: ['orange', 'orange', '#e06c00'], brown: ['marron', 'marron', '#7a4a1e'], purple: ['violet', 'violette', '#7b2cbf'], violet: ['violet', 'violette', '#7b2cbf'],
  black: ['noir', 'noire', '#222222'], gray: ['gris', 'grise', '#5c5c5c'], grey: ['gris', 'grise', '#5c5c5c'], white: ['blanc', 'blanche', '#5c5c5c'],
};
const FORMES: Record<string, string> = {
  rectangle: 'rectangle', triangle: 'triangle', dot: 'rond', circle: 'anneau', diamond: 'losange', arch: 'arche', cross: 'croix', x: 'croix en X',
  bar: 'trait', stripe: 'trait', lower: 'trait', upper: 'trait', backslash: 'trait oblique', slash: 'trait oblique',
};
const FEMININES = new Set(['cross', 'x', 'arch']);

/** Lit `osmc:symbol`, « couleur du tracé:fond:signe:signe… ». */
export function decrireSigne(symbole = ''): string {
  const [, fond = '', ...devant] = symbole.split(':').map((x) => x.trim());
  const signes = devant.flatMap((x) => {
    const [, couleur = '', forme = ''] = /^([a-z]+)_([a-z]+)$/.exec(x) ?? [];
    return COULEURS[couleur] && FORMES[forme] ? [{ couleur: COULEURS[couleur], forme }] : [];
  });
  const un = signes[0];
  if (!un) return '';
  if (/^(lower|upper)$/.test(un.forme)) {
    const teintes = [...(signes.length > 1 ? signes.map((s) => s.couleur[0]) : [COULEURS[fond]?.[0], un.couleur[0]])].filter(Boolean);
    return `trait ${[...new Set(teintes)].join(' et ')}`;
  }
  const sur = COULEURS[fond];
  return `${FORMES[un.forme]} ${un.couleur[FEMININES.has(un.forme) ? 1 : 0]}${sur && fond !== 'white' && sur !== un.couleur ? ` sur fond ${sur[0]}` : ''}`;
}

const RANGS: Record<string, number> = { iwn: 0, nwn: 1, rwn: 2, lwn: 3 };
const propre = (s: string | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim();

function lireItineraire(t: Record<string, string>): Itineraire {
  const [nom, ref, signe] = [propre(t.name), propre(t.ref), decrireSigne(t['osmc:symbol'])];
  const serre = (s: string) => s.replace(/\s/g, '').toLowerCase();
  const rang = RANGS[t.network ?? ''] ?? 4;
  const voulue = (t['osmc:symbol'] ?? '').split(':')[0]!.trim();
  return {
    nom: nom && ref && !serre(nom).includes(serre(ref)) ? `${ref} · ${nom}` : nom || ref || 'Sentier balisé', signe, rang,
    couleur: COULEURS[voulue]?.[2] ?? COULEURS[rang <= 1 ? 'red' : rang === 2 ? 'orange' : 'yellow']![2],
  };
}

/** En projet, ou abandonné : aucune balise à suivre. */
const existe = (t: Record<string, string>): boolean => !/^(proposed|abandoned|disused|removed)$/.test(t.state ?? '');

export function assembler(elements: Element[]): BalisesGardees {
  const voies = new Map<number, Position[]>();
  for (const e of elements) {
    if (e.type !== 'way' || !e.geometry) continue;
    const points = e.geometry.flatMap((p): Position[] => (p ? [[p.lon, p.lat]] : []));
    if (points.length > 1) voies.set(e.id, points);
  }
  // Un long GR revient dans la réponse de chaque portion du parcours.
  const relations = [...new Map(elements.filter((e) => e.type === 'relation' && existe(e.tags ?? {})).map((e) => [e.id, e])).values()]
    .map((e) => ({ itineraire: lireItineraire(e.tags ?? {}), voies: new Set((e.members ?? []).filter((m) => m.type === 'way' && voies.has(m.ref)).map((m) => m.ref)) }))
    .filter((r) => r.voies.size)
    .sort((a, b) => a.itineraire.rang - b.itineraire.rang);
  const suivisDe = new Map<number, number[]>();
  relations.forEach((r, i) => { for (const v of r.voies) suivisDe.set(v, [...(suivisDe.get(v) ?? []), i]); });
  const groupes = new Map<string, { suivis: number[]; lignes: Position[][] }>();
  for (const [v, suivis] of suivisDe) {
    const cle = suivis.join();
    const g = groupes.get(cle) ?? { suivis, lignes: [] };
    g.lignes.push(voies.get(v)!);
    groupes.set(cle, g);
  }
  return {
    itineraires: relations.map((r) => r.itineraire),
    groupes: [...groupes.values()].map(({ suivis, lignes }) => {
      let n = 0;
      const fins = Uint32Array.from(lignes, (l) => (n += l.length));
      return { suivis, points: Int32Array.from(lignes.flat(2), (x) => Math.round(x * 1e6)), fins };
    }),
  };
}

export const lignesDe = ({ points, fins }: GroupeBalise): Position[][] =>
  Array.from(fins, (fin, i) => Array.from({ length: fin - (i ? fins[i - 1]! : 0) }, (_, k): Position => {
    const j = 2 * ((i ? fins[i - 1]! : 0) + k);
    return [points[j]! / 1e6, points[j + 1]! / 1e6];
  }));

const AUSSI_MAX = 5;
/** Ce que dit la carte quand on touche un tronçon. */
export function direItineraires(tous: Itineraire[], suivis: number[]): { nom: string; detail: string; note: string } {
  // Une boucle coupée en deux fiches, une variante du même nom : dites une fois.
  const textes = [...new Map(suivis.map((i) => tous[i]!).map((x) => [`${x.nom}|${x.signe}`, x])).values()];
  const [premier, ...autres] = textes;
  const aussi = autres.slice(0, AUSSI_MAX).map((x) => (x.signe ? `${x.nom} (${x.signe})` : x.nom)).join(', ');
  return {
    nom: premier!.nom, detail: premier!.signe ? `Balisage : ${premier!.signe}` : 'Balisage non décrit',
    note: `${aussi ? `Aussi : ${aussi}${autres.length > AUSSI_MAX ? ` et ${autres.length - AUSSI_MAX} de plus` : ''}. ` : ''}D’après OpenStreetMap : des balises peuvent manquer sur place.`,
  };
}
