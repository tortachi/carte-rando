// Partage d'une rando préparée, par fichier : tout sauf les cartes, trop lourdes, à retélécharger.
import type { Commerce, ContactOsm, CategorieLieu, Delicat, Desserte, Difficulte, Motif, Parking, Signalement, Fiche, Lieu, Meteo, MeteoHeures, MeteoJour, PointProfil, PlanB, PoiSurTrace, Position, Randonnee, Releves, Repere, Rivieres, Reservation, Service, Sommet, Sortie, Trace, Transport, Voirie, Zone } from '../types';
import type { Brouillon } from './dessin';
import { noter } from './erreurs';
import { longueur } from './geo';

const FORMAT = 'carte-rando';
/** On prépare 400 km au plus ; au-delà de cette longueur, le calcul des cartes et du relief figerait le téléphone. */
export const LONGUEUR_MAX_M = 500_000;
export const POINTS_MAX = 200_000;

/** La rando sans rien qui dise que ses cartes ou son relief sont là : l'autre téléphone les téléchargera. */
export const sansCartes = ({ cartes: _cartes, pentes: _pentes, releves, ...rando }: Randonnee): Randonnee => {
  const { cartes: _c, relief: _r, reseau: _s, balises: _b, ...dates } = releves ?? {};
  return { ...rando, ...(releves ? { releves: dates } : {}) };
};

export const ecrirePartage = (r: Randonnee): string => {
  const { sac: _sac, sacPerso: _perso, signalements: _s, reperes: _reperes, prevenu: _p, reservations: _res, etiquettes: _e, perso: _perso2, rivieres: _riv, ...rando } = sansCartes(r); // le sac, les signalements, les repères, les réservations, les étiquettes et le proche prévenu sont personnels
  return JSON.stringify({ format: FORMAT, version: 1, rando });
};

type Objet = Record<string, unknown>;
export function invalide(): never {
  throw new Error('Fichier abîmé, ou qui ne vient pas de l’appli.');
}
export const objet = (v: unknown): Objet => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Objet) : invalide());
export const liste = (v: unknown, max = POINTS_MAX): unknown[] => (Array.isArray(v) && v.length <= max ? v : invalide());
export const nombre = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : invalide());
const nombreOuNul = (v: unknown): number | null => (v === null || v === undefined ? null : nombre(v));
export const chaine = (v: unknown): string => (typeof v === 'string' && v.length <= 20_000 ? v : invalide());
export const date = (v: unknown): string => (/^\d{4}-\d{2}-\d{2}$/.test(chaine(v)) && !Number.isNaN(Date.parse(v as string)) ? (v as string) : invalide());
export const position = (v: unknown): Position => {
  const [lon, lat] = liste(v, 3);
  // 85° : limite des cartes en projection Web Mercator.
  return Math.abs(nombre(lon)) <= 180 && Math.abs(nombre(lat)) <= 85 ? [lon as number, lat as number] : invalide();
};
/** Garde un champ facultatif seulement s'il est présent. */
export const option = <K extends string, T>(cle: K, v: unknown, lire: (v: unknown) => T): { [k in K]?: T } =>
  (v === undefined ? {} : { [cle]: lire(v) }) as { [k in K]?: T };

const contactOsm = (v: unknown): ContactOsm => {
  const c = objet(v);
  const site = typeof c.site === 'string' && /^https?:\/\//i.test(c.site) ? { site: c.site } : {};
  return { nom: chaine(c.nom), ...option('tel', c.tel, chaine), ...site, ...option('horaires', c.horaires, chaine), ...option('majLe', c.majLe, date) };
};
const fiche = (v: unknown): Fiche => {
  const f = objet(v);
  return {
    ...option('acces', f.acces, chaine),
    ...option('remarque', f.remarque, chaine),
    ...option('contact', f.contact, chaine),
    equipements: liste(f.equipements).map(chaine),
    telephones: liste(f.telephones).map(chaine),
    ...option('majLe', f.majLe, date),
    ...option('osm', f.osm, contactOsm),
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
const heures = (v: unknown): MeteoHeures => {
  const h = objet(v);
  const ligne = (x: unknown) => liste(x, 24).map(nombreOuNul);
  return { code: ligne(h.code), t: ligne(h.t), ressenti: ligne(h.ressenti), pluie: ligne(h.pluie), neige: ligne(h.neige), proba: ligne(h.proba), rafales: ligne(h.rafales), uv: ligne(h.uv) };
};
const rivieres = (v: unknown): Rivieres => ({
  luLe: nombre(objet(v).luLe),
  stations: liste(objet(v).stations).map((x) => {
    const r = objet(x);
    return {
      id: chaine(r.id), nom: chaine(r.nom), cours: chaine(r.cours), grandeur: parmi<'debit' | 'hauteur'>('debit', 'hauteur')(r.grandeur), position: position(r.position),
      d: nombre(r.d), ecart: nombre(r.ecart), le: nombre(r.le), valeur: nombre(r.valeur), hier: nombreOuNul(r.hier), habituel: nombreOuNul(r.habituel),
    };
  }),
});
const jour = (v: unknown): MeteoJour => {
  const j = objet(v);
  return {
    ...option('orage', j.orage, (x) => ({ de: nombre(objet(x).de), a: nombre(objet(x).a) })),
    ...option('nuit', j.nuit, (x) => {
      const n = objet(x);
      return { tmin: nombre(n.tmin), pluie: nombre(n.pluie), rafales: nombre(n.rafales), orage: n.orage === true };
    }),
    ...option('neige', j.neige, nombreOuNul), ...option('ressenti', j.ressenti, nombreOuNul), ...option('uv', j.uv, nombreOuNul), ...option('zero', j.zero, nombreOuNul),
    ...option('heures', j.heures, heures),
    date: date(j.date), code: nombreOuNul(j.code), tmin: nombreOuNul(j.tmin), tmax: nombreOuNul(j.tmax),
    pluie: nombreOuNul(j.pluie), proba: nombreOuNul(j.proba), rafales: nombreOuNul(j.rafales),
  };
};
export const meteo = (v: unknown): Meteo => {
  const m = objet(v);
  return {
    releveLe: nombre(m.releveLe),
    points: liste(m.points).map((x) => {
      const p = objet(x);
      return { d: nombre(p.d), alt: nombre(p.alt), position: position(p.position), jours: liste(p.jours).map(jour) };
    }),
  };
};
export const pointProfil = (v: unknown): PointProfil => {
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
    ...(typeof l.potable === 'boolean' ? { potable: l.potable } : {}),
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
const sommet = (v: unknown): Sommet => {
  const s = objet(v);
  return { nom: chaine(s.nom), position: position(s.position), alt: nombre(s.alt), rang: nombre(s.rang) };
};
const commerce = (v: unknown): Commerce => {
  const c = objet(v);
  return {
    id: chaine(c.id), nom: chaine(c.nom), type: parmi<Commerce['type']>('courses', 'pain', 'repas')(c.type), nature: chaine(c.nature),
    position: position(c.position), d: nombre(c.d), ecart: nombre(c.ecart),
    ...option('horaires', c.horaires, chaine), ...option('tel', c.tel, chaine), ...option('majLe', c.majLe, date), ...option('verifieLe', c.verifieLe, nombre),
  };
};
const desserte = (v: unknown): Desserte => {
  const x = objet(v);
  const [a, b, c] = liste(x.trains).map(nombre);
  return { trains: [a ?? 0, b ?? 0, c ?? 0], cars: nombre(x.cars), du: date(x.du), au: date(x.au), ...option('dernier', x.dernier, nombre) };
};
const transport = (v: unknown): Transport => {
  const t = objet(v);
  const bout = (x: unknown) => ({ vol: nombre(objet(x).vol), ...option('pied', objet(x).pied, nombre), ...(objet(x).nonCalcule === true ? { nonCalcule: true } : {}) });
  return {
    id: chaine(t.id), nom: chaine(t.nom), type: parmi<Transport['type']>('train', 'car', 'bateau')(t.type), position: position(t.position), d: nombre(t.d), ecart: nombre(t.ecart),
    ...option('depart', t.depart, bout), ...option('arrivee', t.arrivee, bout), ...(t.saisonnier === true ? { saisonnier: true } : {}), ...option('desserte', t.desserte, desserte), ...option('majLe', t.majLe, date),
  };
};
export const signalement = (v: unknown): Signalement => {
  const s = objet(v);
  return {
    commerce: chaine(s.commerce), nom: chaine(s.nom), nature: chaine(s.nature), position: position(s.position), le: date(s.le),
    motif: parmi<Motif>('ferme', 'horaires', 'absent', 'autre')(s.motif), ...option('texte', s.texte, chaine), ...(s.envoye === true ? { envoye: true } : {}),
  };
};
const repere = (v: unknown): Repere => {
  const r = objet(v);
  return {
    id: chaine(r.id), type: parmi<Repere['type']>('bivouac', 'eau', 'sec', 'danger', 'beau', 'note')(r.type), position: position(r.position),
    d: nombre(r.d), ecart: nombre(r.ecart), le: nombre(r.le), ...option('note', r.note, chaine),
  };
};
const delicat = (v: unknown): Delicat => {
  const p = objet(v);
  const niveau = p.niveau === undefined ? undefined : nombre(p.niveau);
  if (niveau !== undefined && !(Number.isInteger(niveau) && niveau >= 1 && niveau <= 6)) invalide();
  return { type: parmi<Delicat['type']>('sentier', 'via', 'cable', 'echelle', 'gue', 'flou', 'ferme')(p.type), de: nombre(p.de), a: nombre(p.a), position: position(p.position), ...(niveau === undefined ? {} : { niveau }) };
};
const difficulte = (v: unknown): Difficulte => {
  const d = objet(v);
  const metres = liste(d.metres, 6).map(nombre);
  return metres.length === 6 ? { passages: liste(d.passages).map(delicat), metres } : invalide();
};
const parking = (v: unknown): Parking => {
  const p = objet(v);
  return { id: chaine(p.id), nom: chaine(p.nom), position: position(p.position), vol: nombre(p.vol), ...option('places', p.places, nombre), ...(typeof p.payant === 'boolean' ? { payant: p.payant } : {}), ...option('limite', p.limite, chaine) };
};
const service = (v: unknown): Service => {
  const s = objet(v);
  return { id: chaine(s.id), type: parmi<Service['type']>('distributeur', 'pharmacie')(s.type), nom: chaine(s.nom), position: position(s.position), d: nombre(s.d), ecart: nombre(s.ecart), ...option('horaires', s.horaires, chaine) };
};
const portion = (v: unknown): { de: number; a: number } => ({ de: nombre(objet(v).de), a: nombre(objet(v).a) });
const voirie = (v: unknown): Voirie => {
  const o = objet(v);
  return {
    routes: liste(o.routes).map((r) => ({ ...portion(r), nom: chaine(objet(r).nom) })),
    prives: liste(o.prives).map(portion),
    hiver: liste(o.hiver).map((x) => {
      const h = objet(x);
      return { bout: parmi<'depart' | 'arrivee'>('depart', 'arrivee')(h.bout), nom: chaine(h.nom), periode: chaine(h.periode), vol: nombre(h.vol), position: position(h.position) };
    }),
  };
};
const planB = (v: unknown): PlanB => {
  const p = objet(v);
  const ligne = liste(p.ligne).map(position);
  if (ligne.length < 2) invalide();
  return { ...portion(p), ligne, metres: nombre(p.metres), plus: nombre(p.plus), heures: nombre(p.heures), haut: nombre(p.haut), hautPrevu: nombre(p.hautPrevu) };
};
const reservation = (v: unknown): Reservation => {
  const r = objet(v);
  return {
    nuit: chaine(r.nuit), etat: parmi<Reservation['etat']>('appeler', 'attente', 'reserve', 'paye', 'inutile')(r.etat),
    ...option('date', r.date, date), ...option('nuits', r.nuits, nombre), ...option('prix', r.prix, nombre), ...(r.carte === true ? { carte: true } : {}), ...option('note', r.note, chaine),
  };
};
const zone = (v: unknown): Zone => {
  const z = objet(v);
  const passages = liste(z.passages).map((x) => {
    const p = objet(x);
    return { de: nombre(p.de), a: nombre(p.a), entree: position(p.entree) };
  });
  if (!passages.length || !/^FR\d{7}$/.test(chaine(z.id))) invalide(); // l'identifiant sert d'adresse web
  return { id: z.id as string, nom: chaine(z.nom), type: parmi<Zone['type']>('parc', 'integrale', 'reserve', 'biologique', 'faune', 'biotope')(z.type), passages, ...option('majLe', z.majLe, date) };
};
const releves = (v: unknown): Releves => {
  const r = objet(v);
  return { ...option('refuges', r.refuges, nombre), ...option('logements', r.logements, nombre), ...option('commerces', r.commerces, nombre), ...option('lieux', r.lieux, nombre), ...option('sorties', r.sorties, nombre), ...option('voirie', r.voirie, nombre), ...option('zones', r.zones, nombre), ...option('gares', r.gares, nombre), ...option('contacts', r.contacts, nombre), ...option('sentiers', r.sentiers, nombre), ...option('parkings', r.parkings, nombre), ...option('estives', r.estives, nombre) };
};
const source = parmi<Trace['source']>('ign', 'waymarked', 'gpx', 'dessin');
export const brouillon = (v: unknown): Brouillon => {
  const o = objet(v);
  const d = objet(o.dessin);
  const points = liste(d.points).map(position);
  const troncons = liste(d.troncons).map((x) => {
    const t = objet(x);
    const ligne = liste(t.ligne).map(position);
    return ligne.length < 2 ? invalide() : { ligne, droit: t.droit === true, ...option('profil', t.profil, (p) => liste(p).map(pointProfil)) };
  });
  if (!points.length || troncons.length !== points.length - 1) invalide();
  if (o.base === null) return { base: null, dessin: { points, troncons } };
  const b = objet(o.base);
  const morceaux = liste(b.morceaux).map((m) => liste(m).map(position));
  if (!morceaux.length || morceaux.some((m) => m.length < 2)) invalide();
  return { base: { nom: chaine(b.nom), source: source(b.source), morceaux, ...option('ref', b.ref, chaine), ...option('majLe', b.majLe, date) }, dessin: { points, troncons } };
};
const origine = (v: unknown): NonNullable<Randonnee['origine']> => {
  const o = objet(v);
  return { source: source(o.source), ...option('majLe', o.majLe, date) };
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
  // Nouvel identifiant : recevoir une rando n'écrase jamais une des siennes.
  return lireRando(objet(enveloppe.rando), `${maintenant.toString(36)}p`, maintenant);
}

export function lireRando(r: Objet, id: string, creeLe: number): Randonnee {
  const ligne = liste(r.ligne).map(position);
  const metres = longueur(ligne);
  if (ligne.length < 2 || !(metres > 0 && metres <= LONGUEUR_MAX_M)) invalide();
  const gr = r.gr === undefined ? {} : /^\d{1,3}$/.test(chaine(r.gr)) ? { gr: r.gr as string } : invalide();
  return {
    id,
    nom: chaine(r.nom),
    creeLe,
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
    ...option('sommets', r.sommets, (v) => liste(v).map(sommet)),
    ...option('zones', r.zones, (v) => liste(v).map(zone)),
    ...option('difficulte', r.difficulte, difficulte),
    ...option('parkings', r.parkings, (v) => ({ depart: liste(objet(v).depart).map(parking), arrivee: liste(objet(v).arrivee).map(parking) })),
    ...option('estives', r.estives, (v) => liste(v).map((x) => ({ de: nombre(objet(x).de), a: nombre(objet(x).a) }))),
    ...option('commerces', r.commerces, (v) => liste(v).map(commerce)),
    ...option('services', r.services, (v) => liste(v).map(service)),
    ...option('voirie', r.voirie, voirie),
    ...option('plansB', r.plansB, (v) => liste(v, 100).map(planB)),
    ...option('gares', r.gares, (v) => liste(v).map(transport)),
    ...option('arrets', r.arrets, (v) => liste(v).map(transport)),
    ...option('releves', r.releves, releves),
    ...option('origine', r.origine, origine),
    ...option('heureDepart', r.heureDepart, heure),
  };
}

export const essayer = <T>(lire: () => T): T | undefined => {
  try {
    return lire();
  } catch {
    return undefined;
  }
};

/** Avec ce qui reste personnel : sac, signalements, repères, réservations et proche prévenu. */
export const lireFiche = (r: Objet, id: string): Randonnee => ({
  ...lireRando(r, id, nombre(r.creeLe)),
  ...option('sac', r.sac, (s) => liste(s).map(chaine)),
  ...option('rivieres', r.rivieres, rivieres),
  ...option('etiquettes', r.etiquettes, (s) => liste(s, 20).map(chaine)),
  ...option('sacPerso', r.sacPerso, (s) => liste(s).map(chaine)),
  ...option('signalements', r.signalements, (s) => liste(s).map(signalement)),
  ...option('prevenu', r.prevenu, nombre),
  ...option('reservations', r.reservations, (s) => liste(s).map(reservation)),
  ...option('reperes', r.reperes, (s) => liste(s).map(repere)),
  ...option('perso', r.perso, objet),
});

const TEMOIN: Position[] = [[0, 0], [0.01, 0]];
const VIDE: Objet = { nom: '', creeLe: 0, ligne: TEMOIN, profil: [], pois: [], nuits: [], manques: [] };

/**
 * Retire d'une rando ce qui ferait planter l'affichage : réponse incomplète d'un service, ou base abîmée.
 * Rend la même rando si tout est bon, et null si son tracé est inutilisable. `cles` : seulement ce qui vient de changer.
 */
export function assainir(r: Randonnee, cles: string[] = Object.keys(r)): Randonnee | null {
  const lisible = (cle: string, v: unknown) => essayer(() => lireFiche({ ...VIDE, [cle]: v }, r.id)) !== undefined;
  const saine: Objet = { ...r };
  const perdus: string[] = [];
  for (const cle of cles) {
    const v = saine[cle];
    if (lisible(cle, v)) continue;
    if (cle === 'ligne') return null;
    perdus.push(cle);
    if (Array.isArray(v)) saine[cle] = v.filter((x) => lisible(cle, [x])).slice(0, POINTS_MAX);
    else if (cle in VIDE) saine[cle] = cle === 'nom' ? 'Rando sans nom' : VIDE[cle];
    else delete saine[cle];
  }
  if (!perdus.length) return r;
  const { pois, nuits } = saine as unknown as Randonnee;
  if (perdus.includes('pois')) saine.nuits = nuits.filter((n) => pois.some((p) => p.id === n));
  noter('données abîmées retirées', perdus.join(', '));
  return saine as unknown as Randonnee;
}
