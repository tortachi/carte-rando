// Annonces vocales : quoi dire, et à quel endroit du parcours. La voix est celle du téléphone, sans réseau.
import type { PoiSurTrace, Randonnee, Reglages } from '../types';
import { ecrireLitres, litres, LONG_SEC_H, MAX_LITRES, tronconSec } from './eau';
import { estCamping } from './etapes';
import { nomDelicat, serieux } from './difficulte';
import { pointsEau } from './lieux';
import { montees } from './montee';
import { reglesDe, titreZone } from './reglementation';
import { nomRepere, TYPES_REPERE } from './reperes';
import { tempsRestant } from './temps';

export interface Annonce {
  id: string;
  /** Endroit du parcours où parler, en mètres depuis le départ. */
  d: number;
  texte: string;
}

/** Un bond plus long vient d'une reprise du suivi : on ne récite pas tout ce qui a été manqué. */
const BOND_M = 300;

const parler = (m: number): string => {
  if (m < 1000) return `${Math.round(m / 50) * 50} mètres`;
  const km = Math.round(m / 100) / 10;
  return `${String(km).replace('.', ',')} kilomètre${km >= 2 ? 's' : ''}`;
};

export function direDuree(heures: number): string {
  const minutes = Math.max(5, Math.round((heures * 60) / 5) * 5);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h && `${h === 1 ? 'une' : h} heure${h > 1 ? 's' : ''}`, m && `${m} minutes`].filter(Boolean).join(' ');
}

/** Toutes les annonces du parcours, dans l'ordre de marche. */
export function annoncesPrevues(rando: Randonnee, total: number, reglages: Pick<Reglages, 'vitesseKmh' | 'monteeMh'>): Annonce[] {
  const sortie: Annonce[] = [];
  /** Prévient à chaque distance donnée avant le but, si le but n'est pas trop près du départ. */
  const avant = (id: string, d: number, distances: number[], dire: (m: number) => string) => {
    for (const m of distances) if (d - m > 0) sortie.push({ id: `${id}-${m}`, d: d - m, texte: dire(m) });
  };
  const but = (p: Pick<PoiSurTrace, 'id' | 'nom' | 'd'>, nuit: boolean) =>
    avant(p.id, p.d, [2000, 300], (m) =>
      `${p.nom}${nuit ? ', votre étape de ce soir,' : ''} dans ${parler(m)}${m >= 1000 ? `, environ ${direDuree(tempsRestant(rando.profil, p.d - m, p.d, reglages).heures)}` : ''}.`);

  for (const p of rando.pois) if (p.type === 'refuge' && p.d < total - 50 && (!estCamping(p) || rando.nuits.includes(p.id))) but(p, rando.nuits.includes(p.id));
  but({ id: 'arrivee', nom: 'Arrivée', d: total }, false);
  const eaux = pointsEau(rando.pois, rando.lieux);
  for (const [i, e] of eaux.entries()) {
    // « Point d'eau Lac de Tignes » : ne pas dire deux fois « point d'eau ».
    const nom = e.nom.replace(/^point d['’]eau\s*/i, '');
    const sec = tronconSec(rando.profil, rando.commerces, e.d, eaux[i + 1]?.d ?? total, reglages);
    if (sec.heures >= LONG_SEC_H) {
      const aPorter = litres(sec.heures);
      avant(`eau-${e.d}`, e.d, [1000, 200], (m) => `Dernière eau dans ${parler(m)}${nom && ` : ${nom}`}. Ensuite, plus rien pendant ${direDuree(sec.heures)} : ${aPorter > MAX_LITRES ? 'remplissez tout ce que vous avez' : `remplissez ${ecrireLitres(aPorter)}`}.`);
      continue;
    }
    avant(`eau-${e.d}`, e.d, [200], (m) => `Point d’eau dans ${parler(m)}${nom && ` : ${nom}`}.`);
  }
  for (const l of rando.lieux ?? []) {
    if (l.categorie === 'eau' || !(l.remarquable || l.categorie === 'vue')) continue;
    avant(l.id, l.d, [150], () => `${l.categorie === 'vue' ? 'Point de vue' : 'À voir'} : ${l.nom}${l.ecart > 50 ? `, à ${parler(l.ecart)} du chemin` : ''}.`);
  }
  for (const r of rando.reperes ?? []) {
    const type = TYPES_REPERE[r.type].nom;
    avant(r.id, r.d, [200], (m) => `Votre repère dans ${parler(m)} : ${type}${r.note ? `, ${nomRepere(r)}` : ''}${r.ecart > 50 ? `, à ${parler(r.ecart)} du chemin` : ''}.`);
  }
  (rando.difficulte?.passages ?? []).filter(serieux).forEach((p, i) =>
    avant(`delicat-${i}`, p.de, [300], (m) => `Attention, dans ${parler(m)} : ${nomDelicat(p)}${p.a - p.de > 100 ? `, sur ${parler(p.a - p.de)}` : ''}.`));
  for (const z of rando.zones ?? []) {
    if (z.type === 'biotope') continue;
    const { chiens } = reglesDe(z);
    // Une seule fois par zone : un sentier qui longe la limite entre et sort sans cesse.
    avant(z.id, z.passages[0]!.de, [200], (m) => `Dans ${parler(m)}, ${titreZone(z).replace(' · ', ', ')}.${chiens ? ` Chiens : ${chiens}.` : ''}`);
  }
  montees(rando.profil).forEach((c, i) => {
    const t = tempsRestant(rando.profil, c.de, c.a, reglages);
    sortie.push({ id: `montee-${i}`, d: Math.max(1, c.de), texte: `Début de montée : ${Math.round(t.plus / 10) * 10} mètres de dénivelé, environ ${direDuree(t.heures)}.` });
    sortie.push({ id: `sommet-${i}`, d: c.a, texte: 'Fin de la montée.' });
  });
  return sortie.sort((a, b) => a.d - b.d);
}

/** Annonces franchies entre deux positions, hors de celles déjà dites (le GPS avance et recule un peu). */
export function aDire(annonces: Annonce[], avant: number, d: number, dites: Set<string>): Annonce[] {
  if (d <= avant || d - avant > BOND_M) return [];
  return annonces.filter((a) => a.d > avant && a.d <= d && !dites.has(a.id));
}
