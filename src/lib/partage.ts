// Partage d'une rando préparée, par fichier : tout sauf les cartes, trop lourdes, à retélécharger.
import type { CategorieLieu, Fiche, Lieu, Meteo, MeteoJour, PointProfil, PoiSurTrace, Position, Randonnee, Releves, Sortie, Trace } from '../types';
import { longueur } from './geo';

const FORMAT = 'carte-rando';

export const ecrirePartage = ({ cartes: _cartes, sac: _sac, sacPerso: _perso, releves, ...rando }: Randonnee): string => {
  // Le sac est personnel. Ni cartes ni relief : l'autre téléphone les téléchargera.
  const { cartes: _c, relief: _r, ...dates } = releves ?? {};
  return JSON.stringify({ format: FORMAT, version: 1, rando: { ...rando, ...(releves ? { releves: dates } : {}) } });
};

type Objet = Record<string, unknown>;
const invalide = (): never => {
  throw new Error('Ce fichier n’est pas une rando partagée valide.');
};
const objet = (v: unknown): Objet => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Objet) : invalide());
const liste = (v: unknown, max = 200_000): unknown[] => (Array.isArray(v) && v.length <= max ? v : invalide());
const nombre = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : invalide());
const nombreOuNul = (v: unknown): number | null => (v === null || v === undefined ? null : nombre(v));
const chaine = (v: unknown): string => (typeof v === 'string' && v.length <= 20_000 ? v : invalide());
const date = (v: unknown): string => (/^\d{4}-\d{2}-\d{2}$/.test(chaine(v)) && !Number.isNaN(Date.parse(v as string)) ? (v as string) : invalide());
const position = (v: unknown): Position => {
  const [lon, lat] = liste(v, 3);
  // 85° : limite des cartes en projection Web Mercator.
  return Math.abs(nombre(lon)) <= 180 && Math.abs(nombre(lat)) <= 85 ? [lon as number, lat as number] : invalide();
};
/** Garde un champ facultatif seulement s'il est présent. */
const option = <K extends string, T>(cle: K, v: unknown, lire: (v: unknown) => T): { [k in K]?: T } =>
  (v === undefined ? {} : { [cle]: lire(v) }) as { [k in K]?: T };

const fiche = (v: unknown): Fiche => {
  const f = objet(v);
  return {
    ...option('acces', f.acces, chaine),
    ...option('remarque', f.remarque, chaine),
    ...option('contact', f.contact, chaine),
    equipements: liste(f.equipements).map(chaine),
    telephones: liste(f.telephones).map(chaine),
    ...option('majLe', f.majLe, date),
  };
};
const poi = (v: unknown): PoiSurTrace => {
  const p = objet(v);
  const lien = typeof p.lien === 'string' && p.lien.startsWith('https://www.refuges.info/') ? { lien: p.lien } : {};
  return {
    id: chaine(p.id), nom: chaine(p.nom), detail: chaine(p.detail),
    type: p.type === 'eau' ? 'eau' : 'refuge',
    position: position(p.position), d: nombre(p.d), ecart: nombre(p.ecart),
    ...lien,
    ...option('fiche', p.fiche, fiche),
  };
};
const jour = (v: unknown): MeteoJour => {
  const j = objet(v);
  return {
    date: date(j.date), code: nombreOuNul(j.code), tmin: nombreOuNul(j.tmin), tmax: nombreOuNul(j.tmax),
    pluie: nombreOuNul(j.pluie), proba: nombreOuNul(j.proba), rafales: nombreOuNul(j.rafales),
  };
};
const meteo = (v: unknown): Meteo => {
  const m = objet(v);
  return {
    releveLe: nombre(m.releveLe),
    points: liste(m.points).map((x) => {
      const p = objet(x);
      return { d: nombre(p.d), alt: nombre(p.alt), position: position(p.position), jours: liste(p.jours).map(jour) };
    }),
  };
};
const pointProfil = (v: unknown): PointProfil => {
  const p = objet(v);
  return { d: nombre(p.d), alt: nombreOuNul(p.alt) };
};

const parmi = <T extends string>(...valeurs: T[]) => (v: unknown): T => (valeurs.includes(v as T) ? (v as T) : invalide());
const lieu = (v: unknown): Lieu => {
  const l = objet(v);
  return {
    id: chaine(l.id), nom: chaine(l.nom), nature: chaine(l.nature),
    categorie: parmi<CategorieLieu>('vue', 'nature', 'patrimoine', 'passage', 'eau')(l.categorie),
    position: position(l.position), d: nombre(l.d), ecart: nombre(l.ecart),
    ...(l.remarquable === true ? { remarquable: true } : {}),
    ...option('majLe', l.majLe, date),
    ...option('precision', l.precision, nombre),
  };
};
const sortie = (v: unknown): Sortie => {
  const s = objet(v);
  const trace = liste(s.trace).map(position);
  if (!trace.length) invalide();
  return { id: chaine(s.id), d: nombre(s.d), route: chaine(s.route), metres: nombre(s.metres), plus: nombre(s.plus), moins: nombre(s.moins), trace };
};
const releves = (v: unknown): Releves => {
  const r = objet(v);
  return { ...option('refuges', r.refuges, nombre), ...option('lieux', r.lieux, nombre), ...option('sorties', r.sorties, nombre) };
};
const origine = (v: unknown): NonNullable<Randonnee['origine']> => {
  const o = objet(v);
  return { source: parmi<Trace['source']>('ign', 'waymarked', 'gpx')(o.source), ...option('majLe', o.majLe, date) };
};
const heure = (v: unknown): string => (/^([01]\d|2[0-3]):[0-5]\d$/.test(chaine(v)) ? (v as string) : invalide());

/** Relit un fichier reçu. Tout est vérifié : il vient d'ailleurs et une rando abîmée bloquerait l'appli. */
export function lirePartage(texte: string, maintenant = Date.now()): Randonnee {
  let brut: unknown;
  try {
    brut = JSON.parse(texte);
  } catch {
    invalide();
  }
  const enveloppe = objet(brut);
  if (enveloppe.format !== FORMAT || enveloppe.version !== 1) invalide();
  const r = objet(enveloppe.rando);
  const ligne = liste(r.ligne).map(position);
  if (ligne.length < 2 || !(longueur(ligne) > 0)) invalide();
  const gr = r.gr === undefined ? {} : /^\d{1,3}$/.test(chaine(r.gr)) ? { gr: r.gr as string } : invalide();
  return {
    // Nouvel identifiant : recevoir une rando n'écrase jamais une des siennes.
    id: `${maintenant.toString(36)}p`,
    nom: chaine(r.nom),
    creeLe: maintenant,
    ligne,
    profil: liste(r.profil).map(pointProfil),
    pois: liste(r.pois).map(poi).sort((a, b) => a.d - b.d),
    nuits: liste(r.nuits).map(chaine),
    manques: liste(r.manques).map(chaine),
    ...option('depart', r.depart, date),
    ...option('meteo', r.meteo, meteo),
    ...gr,
    ...option('lieux', r.lieux, (v) => liste(v).map(lieu)),
    ...option('sorties', r.sorties, (v) => liste(v).map(sortie)),
    ...option('releves', r.releves, releves),
    ...option('origine', r.origine, origine),
    ...option('heureDepart', r.heureDepart, heure),
  };
}
