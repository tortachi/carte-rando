// Recherche d'un itinéraire dans les deux bases à la fois, avec les façons courantes d'écrire « GR 107 ».
import { chercherIgn, type Resultat } from './sources/ign';
import { chercherWaymarked } from './sources/waymarked';

/** « gr107 », « GR®-107 », « gr n° 107 » → « GR 107 ». */
export const normaliser = (texte: string): string =>
  texte.trim().replace(/\s+/g, ' ').replace(/\b(grp|gr|pr)\s*®?\s*(?:n\s*°)?\s*-?\s*(?=\d)/gi, (_, t: string) => `${t.toUpperCase()} `);

const numero = (texte: string): string | undefined => /^(?:GRP?|PR) (\d+[A-Z]?(?:[.-]\d+)?)$/i.exec(texte)?.[1]?.toUpperCase();

/** 0 : le GR demandé ; 1 : une de ses variantes ; 2 : le reste. */
function rang(r: Resultat, n: string): number {
  const ref = normaliser(r.ref ?? '').toUpperCase().replace(/^(GRP?|PR) /, '');
  // Un « 107 » local, souvent à l'étranger, n'est pas le GR 107.
  if (ref === n) return r.grand || /^\s*(GR|PR)/i.test(r.ref ?? '') ? 0 : 2;
  return new RegExp(`(^|[^\\d])${n.replace('.', '\\.')}(?!\\d)`, 'i').test(`${r.ref ?? ''} ${r.nom}`) ? 1 : 2;
}

/**
 * Parties d'un GR qui ne portent que son numéro (« 107 », Portella Blanca → Foix). On les cherche par le nom du GR :
 * le numéro seul ramène des sentiers du monde entier, dans un ordre qui change d'une fois à l'autre.
 */
async function tronconsNationaux(trouves: Resultat[], n: string): Promise<Resultat[]> {
  const nom = trouves.find((r) => rang(r, n) === 0 && r.nom.includes(' · '))?.nom.split(' · ')[1]?.split(' - ')[0];
  if (!nom) return [];
  try {
    return (await chercherWaymarked(nom)).filter((r) => r.ref === n && r.grand);
  } catch {
    return []; // un complément : la liste principale suffit
  }
}

export async function chercherPartout(saisie: string): Promise<{ resultats: Resultat[]; enPanne: string[] }> {
  const texte = normaliser(saisie);
  const n = numero(texte);
  const [osm, ign] = await Promise.allSettled([chercherWaymarked(texte), chercherIgn(texte)]);
  if (osm.status === 'rejected' && ign.status === 'rejected') throw osm.reason;
  const sansPrefixe = n && osm.status === 'fulfilled' ? await tronconsNationaux(osm.value, n) : [];
  const vus = new Set<string>();
  let resultats = [...(osm.status === 'fulfilled' ? osm.value : []), ...sansPrefixe, ...(ign.status === 'fulfilled' ? ign.value : [])]
    .filter((r) => !vus.has(`${r.source}${r.id}`) && vus.add(`${r.source}${r.id}`));
  if (n) {
    const proches = resultats.filter((r) => rang(r, n) < 2);
    // Un « GR 10 » n'intéresse pas qui cherche le GR 107 ; sans rien de mieux, on montre tout de même.
    if (proches.length) resultats = proches;
    resultats.sort((a, b) => rang(a, n) - rang(b, n));
  }
  return { resultats, enPanne: [...(osm.status === 'rejected' ? ['OpenStreetMap'] : []), ...(ign.status === 'rejected' ? ['IGN'] : [])] };
}
