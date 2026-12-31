// Gardé pour toutes les randos : fiche médicale et listes de sac.
export interface ModeleSac { nom: string; affaires: string[] }
export interface FicheMedicale { nom?: string; prevenir?: string; groupe?: string; allergies?: string; traitements?: string; assurance?: string }
export const CHAMPS_FICHE: [keyof FicheMedicale, string][] = [
  ['nom', 'Nom et âge'], ['prevenir', 'Personne à prévenir et son téléphone'], ['groupe', 'Groupe sanguin'],
  ['allergies', 'Allergies'], ['traitements', 'Traitements et maladies'], ['assurance', 'Assurance secours et numéro de contrat'],
];
/** Gardé pour toutes les randos, et mis dans la sauvegarde. */
export interface Divers { fiche?: FicheMedicale; modelesSac?: ModeleSac[] }

const texte = (v: unknown): string | undefined => (typeof v === 'string' && v.length <= 300 ? v : undefined);
const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Lit sans jamais échouer : une valeur abîmée est ignorée, les autres restent. */
export function lireDivers(v: unknown): Divers {
  if (!estObjet(v)) return {};
  const fiche = estObjet(v.fiche) ? Object.fromEntries(CHAMPS_FICHE.flatMap(([k]) => { const t = texte((v.fiche as Record<string, unknown>)[k]); return t ? [[k, t]] : []; })) as FicheMedicale : {};
  const modeles = (Array.isArray(v.modelesSac) ? v.modelesSac : []).flatMap((m: unknown): ModeleSac[] => {
    if (!estObjet(m) || !texte(m.nom) || !Array.isArray(m.affaires)) return [];
    return [{ nom: m.nom as string, affaires: m.affaires.filter((a): a is string => Boolean(texte(a))).slice(0, 200) }];
  }).slice(0, 20);
  return { ...(Object.keys(fiche).length ? { fiche } : {}), ...(modeles.length ? { modelesSac: modeles } : {}) };
}
/** Ce téléphone l'emporte ; la sauvegarde complète. */
export function reunirDivers(ici: Divers, recu: Divers): Divers {
  const noms = new Set((ici.modelesSac ?? []).map((m) => m.nom));
  const modelesSac = [...(ici.modelesSac ?? []), ...(recu.modelesSac ?? []).filter((m) => !noms.has(m.nom))].slice(0, 20);
  const fiche = { ...recu.fiche, ...ici.fiche };
  return { ...(Object.keys(fiche).length ? { fiche } : {}), ...(modelesSac.length ? { modelesSac } : {}) };
}
