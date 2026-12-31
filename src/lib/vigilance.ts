// Points de vigilance du parcours, dits en clair : pour « Prêt à partir ? » et pour la liste de la partie « Le chemin ».
import type { Randonnee, Reglages } from '../types';
import { instantA } from './dates';
import type { Etape } from './etapes';
import { longueur, positionA } from './geo';
import { nevesProbables } from './neves';
import { sansSortie } from './sansSortie';
import { formaterDistance, formaterDuree, PART_PAUSES, soleil, tempsRestant } from './temps';
import { fuseauDe } from './territoires';

export interface Vigilance {
  id: 'sortie' | 'routes' | 'prives' | 'hiver' | 'neves';
  titre: string;
  /** Ce qu'il faut en faire. */
  conseil: string;
  lignes: string[];
}

const km = (m: number) => (m / 1000).toFixed(1).replace('.', ',');
const entre = (x: { de: number; a: number }): string => `km ${km(x.de)} à ${km(x.a)}`;
/** Neige et fermetures de routes : de novembre à début juin. */
const saisonFroide = (date: string): boolean => date.slice(5) >= '10-15' || date.slice(5) <= '06-15';

/** Passe-t-on là avant le lever ou après le coucher du soleil, à l'heure de départ prévue ? */
function deNuit(rando: Randonnee, etapes: Etape[], x: { de: number; a: number }, reglages: Reglages): boolean {
  const e = etapes.find((y) => !y.repos && y.a > x.de);
  if (!e) return false;
  const depart = instantA(e.date, rando.heureDepart ?? '08:00', fuseauDe(rando.ligne[0]!)).getTime();
  const a = (d: number) => new Date(depart + tempsRestant(rando.profil, e.de, d, reglages).heures * (1 + PART_PAUSES) * 3_600_000);
  const s = soleil(positionA(rando.ligne, x.de), new Date(`${e.date}T12:00:00`));
  return s !== null && (a(Math.max(e.de, x.de)) < s.lever || a(Math.min(e.a, x.a)) > s.coucher);
}

export function vigilances(rando: Randonnee, etapes: Etape[], reglages: Reglages): Vigilance[] {
  const total = longueur(rando.ligne);
  const v: Vigilance[] = [];
  const loin = rando.sorties ? sansSortie(rando.sorties, rando.profil, total, reglages) : [];
  if (loin.length) v.push({
    id: 'sortie', titre: 'Loin de toute route', lignes: loin.map((x) => `${entre(x)} : ${Number.isFinite(x.pire) ? `jusqu’à ${formaterDuree(x.pire)} de marche` : 'aucune sortie connue'}`),
    conseil: 'Plus de 2 h pour rejoindre une route. À passer par temps sûr, avec de la marge.',
  });
  const { routes = [], prives = [], hiver = [] } = rando.voirie ?? {};
  if (routes.length) v.push({
    id: 'routes', titre: 'À pied sur une route', lignes: routes.map((r) => `${entre(r)} : ${r.nom || 'route'}, ${formaterDistance(r.a - r.de)}${deNuit(rando, etapes, r, reglages) ? ' · ⚠ de nuit à l’heure prévue' : ''}`),
    conseil: 'Route passante hors agglomération, le plus souvent sans trottoir. De jour, à gauche face aux voitures, en file.',
  });
  if (prives.length) v.push({ id: 'prives', titre: 'Accès réservé', lignes: prives.map(entre), conseil: 'Réservé aux ayants droit d’après l’IGN : vérifiez que le passage à pied est permis.' });
  const departs = etapes.map((e) => e.date);
  if (hiver.length && departs.some(saisonFroide)) v.push({
    id: 'hiver', titre: 'Routes fermées une partie de l’année', lignes: hiver.map((h) => `${h.nom}, ${h.periode}, à ${formaterDistance(h.vol)} ${h.bout === 'depart' ? 'du départ' : 'de l’arrivée'}`),
    conseil: 'Dates habituelles d’après l’IGN ; la neige les avance ou les retarde. Vérifiez l’état des routes du département avant de partir.',
  });
  const neves = [...new Map(etapes.flatMap((e) => nevesProbables(rando, e.date).filter((n) => n.a > e.de && n.de < e.a)).map((n) => [n.de, n])).values()];
  if (neves.length) v.push({
    id: 'neves', titre: 'Névés probables', lignes: neves.map((n) => `${entre(n)} : versant nord à ${n.degres}°, vers ${Math.round(n.alt / 50) * 50} m`),
    conseil: 'Pentes raides, au nord et en altitude : la neige y tient souvent tard. Règle générale, pas une mesure : demandez au refuge. Dure le matin, elle fait glisser.',
  });
  return v;
}
