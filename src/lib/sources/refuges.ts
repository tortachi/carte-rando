// Refuges, gîtes, cabanes et points d'eau de refuges.info (CC BY-SA).
import type { Fiche as Details, Poi, PoiSurTrace, Position } from '../../types';
import { projeter } from '../geo';
import { lireJson } from '../http';
import { option } from '../partage';
import { jourDe } from './bdtopo';

interface Fiche {
  id: number;
  geometry: { coordinates: Position };
  properties: {
    nom: string | null;
    lien?: string;
    type?: { valeur?: string };
    coord?: { alt?: number };
    places?: { valeur?: number };
    etat?: { valeur?: string };
    acces?: Texte;
    remarque?: Texte;
    proprio?: Texte;
    info_comp?: Record<string, { nom?: string; valeur?: string | number | null }>;
    date?: { derniere_modif?: string };
  };
}

interface Texte {
  valeur?: string | null;
}

/** Détruit ou fermé : à ne jamais proposer pour la nuit ni pour l'eau. */
export const horsService = (f: Fiche): boolean => /^(détruit|fermé)/i.test(f.properties.etat?.valeur ?? '');

/** Les auteurs mettent en forme avec des codes de forum : « [u]Dates[/u] », « [url=https://…]site[/url] ». */
export const sansCodes = (t: string): string =>
  t.replace(/\[url=([^\]\s]+)\]([\s\S]*?)\[\/(?:url)?\]/gi, '$2 ($1)').replace(/\[\/?(?:[bius]|url|img|quote|list|color|size|\*)?(?:=[^\]]*)?\]/gi, '');

/** Texte d'une rubrique ; les fiches non remplies contiennent parfois « ? ». */
const texte = (t?: Texte): string | undefined => {
  const v = sansCodes(t?.valeur?.replace(/\r/g, '') ?? '').trim();
  return v && v !== '?' ? v : undefined;
};

export function versFiche(f: Fiche): Details {
  const p = f.properties;
  const acces = texte(p.acces);
  const remarque = texte(p.remarque);
  const contact = texte(p.proprio);
  const numeros = `${contact ?? ''}\n${remarque ?? ''}`.match(/(?:\+33 ?|0)[1-9](?:[ .-]?\d{2}){4}/g) ?? [];
  return {
    ...(acces ? { acces } : {}),
    ...(remarque ? { remarque } : {}),
    ...(contact ? { contact } : {}),
    equipements: Object.entries(p.info_comp ?? {})
      // Les places sont déjà dans le résumé ; « manque un mur : non » n'apprend rien.
      .filter(([cle, v]) => cle !== 'places' && v.nom && v.valeur && !(cle === 'manque_un_mur' && v.valeur === 'Non'))
      .map(([, v]) => `${v.nom} : ${v.valeur}`),
    telephones: [...new Set(numeros)],
    ...option('majLe', jourDe(p.date?.derniere_modif), String),
  };
}

export function versPoi(f: Fiche): Poi {
  const p = f.properties;
  const valeur = p.type?.valeur ?? 'abri';
  const eau = valeur === "point d'eau";
  return {
    id: String(f.id),
    nom: p.nom?.trim() || 'Sans nom',
    type: eau ? 'eau' : 'refuge',
    detail: [valeur, p.coord?.alt && `${p.coord.alt} m`, !eau && p.places?.valeur && `${p.places.valeur} place${p.places.valeur > 1 ? 's' : ''}`, p.etat?.valeur]
      .filter(Boolean)
      .join(' · '),
    position: f.geometry.coordinates,
    fiche: versFiche(f),
    ...(p.lien?.startsWith('https://www.refuges.info/') ? { lien: p.lien } : {}),
  };
}

/** Points situés à moins de `marge` mètres du tracé, dans l'ordre de marche ; `hors` : détruit ou fermé. */
export async function fichesLeLong(ligne: Position[], marge: number): Promise<{ poi: PoiSurTrace; hors: boolean }[]> {
  const m = marge / 70_000;
  // Pas de Math.min(...points) : un long GPX dépasse le nombre d'arguments permis.
  const [ouest, sud, est, nord] = ligne.reduce(
    ([o, s, e, n], [x, y]) => [Math.min(o, x), Math.min(s, y), Math.max(e, x), Math.max(n, y)],
    [Infinity, Infinity, -Infinity, -Infinity],
  );
  const bbox = [ouest - m, sud - m, est + m, nord + m]
    .map((v) => v.toFixed(4))
    .join(',');
  const { features } = await lireJson<{ features: Fiche[] }>(
    `https://www.refuges.info/api/bbox?bbox=${bbox}&type_points=cabane,refuge,gite,pt_eau&nb_points=all&detail=complet&format=geojson&format_texte=texte`,
    'refuges.info',
  );
  return features
    .map((f) => {
      const poi = versPoi(f);
      return { poi: { ...poi, ...projeter(ligne, poi.position) }, hors: horsService(f) };
    })
    .filter(({ poi }) => poi.ecart <= marge)
    .sort((a, b) => a.poi.d - b.poi.d);
}
