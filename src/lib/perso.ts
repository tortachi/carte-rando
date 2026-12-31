// Ce que l'utilisateur ajoute à une rando pour lui seul : dépenses, poids et porteurs du sac, avis. Jamais partagé.
import type { Perso } from '../types';

export const euros = (n: number): string => `${n.toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} €`;

/** Nuits et autres frais ; `personnes` partagent le tout à parts égales. */
export function budget(nuits: number, perso: Perso | undefined): { nuits: number; autres: number; total: number; parPersonne: number } {
  const autres = (perso?.frais ?? []).reduce((s, f) => s + f.prix, 0);
  const total = nuits + autres;
  return { nuits, autres, total, parPersonne: total / Math.max(1, perso?.personnes ?? 1) };
}

/** Poids des affaires cochées, par porteur ; `sansPoids` : affaires cochées et jamais pesées. */
export function peser(prets: string[], perso: Perso | undefined): { total: number; sansPoids: number; porteurs: { nom: string; grammes: number }[] } {
  const parPorteur = new Map<string, number>();
  let sansPoids = 0;
  for (const id of prets) {
    const g = perso?.poids?.[id];
    if (g === undefined) sansPoids++;
    else parPorteur.set(perso?.porteurs?.[id] ?? '', (parPorteur.get(perso?.porteurs?.[id] ?? '') ?? 0) + g);
  }
  const porteurs = [...parPorteur].map(([nom, grammes]) => ({ nom, grammes })).sort((a, b) => b.grammes - a.grammes);
  return { total: porteurs.reduce((s, p) => s + p.grammes, 0), sansPoids, porteurs };
}
export const kilos = (g: number): string => (g < 1000 ? `${Math.round(g)} g` : `${(g / 1000).toFixed(1).replace('.', ',')} kg`);

export interface ModeleSac { nom: string; affaires: string[]; poids: Record<string, number> }
export interface FicheMedicale { nom?: string; prevenir?: string; groupe?: string; allergies?: string; traitements?: string; assurance?: string }
export const CHAMPS_FICHE: [keyof FicheMedicale, string][] = [
  ['nom', 'Nom et âge'], ['prevenir', 'Personne à prévenir et son téléphone'], ['groupe', 'Groupe sanguin'],
  ['allergies', 'Allergies'], ['traitements', 'Traitements et maladies'], ['assurance', 'Assurance secours et numéro de contrat'],
];
/** Gardé pour toutes les randos, et mis dans la sauvegarde. */
export interface Divers { fiche?: FicheMedicale; modelesSac?: ModeleSac[]; objectifKm?: number }

const texte = (v: unknown): string | undefined => (typeof v === 'string' && v.length <= 300 ? v : undefined);
const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const poidsSurs = (v: unknown): Record<string, number> =>
  estObjet(v) ? Object.fromEntries(Object.entries(v).filter((x): x is [string, number] => typeof x[1] === 'number' && x[1] >= 0 && x[1] <= 100_000)) : {};

/** Lit sans jamais échouer : une valeur abîmée est ignorée, les autres restent. */
export function lireDivers(v: unknown): Divers {
  if (!estObjet(v)) return {};
  const fiche = estObjet(v.fiche) ? Object.fromEntries(CHAMPS_FICHE.flatMap(([k]) => { const t = texte((v.fiche as Record<string, unknown>)[k]); return t ? [[k, t]] : []; })) as FicheMedicale : {};
  const modeles = (Array.isArray(v.modelesSac) ? v.modelesSac : []).flatMap((m: unknown): ModeleSac[] => {
    if (!estObjet(m) || !texte(m.nom) || !Array.isArray(m.affaires)) return [];
    return [{ nom: m.nom as string, affaires: m.affaires.filter((a): a is string => Boolean(texte(a))).slice(0, 200), poids: poidsSurs(m.poids) }];
  }).slice(0, 20);
  const km = v.objectifKm;
  return { ...(Object.keys(fiche).length ? { fiche } : {}), ...(modeles.length ? { modelesSac: modeles } : {}), ...(typeof km === 'number' && km > 0 && km <= 20_000 ? { objectifKm: km } : {}) };
}
/** Ce téléphone l'emporte ; la sauvegarde complète. */
export function reunirDivers(ici: Divers, recu: Divers): Divers {
  const noms = new Set((ici.modelesSac ?? []).map((m) => m.nom));
  const modelesSac = [...(ici.modelesSac ?? []), ...(recu.modelesSac ?? []).filter((m) => !noms.has(m.nom))].slice(0, 20);
  const fiche = { ...recu.fiche, ...ici.fiche };
  const objectifKm = ici.objectifKm ?? recu.objectifKm;
  return { ...(Object.keys(fiche).length ? { fiche } : {}), ...(modelesSac.length ? { modelesSac } : {}), ...(objectifKm ? { objectifKm } : {}) };
}
