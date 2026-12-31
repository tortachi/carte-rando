// Contrôle avant départ : ce qui manque ou mérite un coup d'œil, rassemblé en une seule liste.
import type { Randonnee, Reglages, Transport } from '../types';
import { avisBivouac } from './bivouac';
import { gareProche } from './correspondance';
import { avisAlertes, type Connues } from './avisDuJour';
import { ajouterJours, formaterJour } from './dates';
import { delicatsDevant, direConnu, niveauMax, NIVEAUX, nomDelicat, partConnue, serieux } from './difficulte';
import { sansTrain } from './desserte';
import { ecrireLitres, faitChaud, litres, MAX_LITRES, plusLongSansEau } from './eau';
import { arriveeDeNuit, estBivouac, estGarde, etapesDe, type Etape } from './etapes';
import { effort, etapesTropDures, type Passe } from './effort';
import { derniereOccasion, especes } from './especes';
import { distance, longueur } from './geo';
import { euros, nuitees, resumer } from './reservations';
import { altitudeA, formaterDistance, formaterDuree, sansRelief } from './temps';
import { vigilances } from './vigilance';
import { aSurveiller, meteoNuit, peuSure, risquesNuit, vieille } from './meteo';

export type Etat = 'manque' | 'attention' | 'bon' | 'attente';
/** Ce que fait le bouton : agir tout de suite, ou mener à la bonne partie de l'écran. */
export type Action = 'cartes' | 'actualiser' | 'sauvegarder' | 'gps' | 'nuits' | 'jour' | 'etapes' | 'acces' | 'sac' | 'lieux' | 'reservations' | 'difficulte' | 'alertes' | 'vigilance' | 'argent';

export interface Point {
  id: string;
  titre: string;
  etat: Etat;
  texte: string;
  action?: Action;
}

/** Ce que seul le téléphone sait ; null tant qu'il n'a pas répondu, absent s'il ne sait pas répondre. */
export interface Telephone {
  /** Images de carte manquantes. */
  manquantes: number | null;
  /** Trop d'images pour être téléchargées. */
  tropGrand?: boolean;
  /** Moment de la dernière sauvegarde ; null si elle n'a jamais été faite. */
  sauvegarde?: number | null | undefined;
  /** Vrai si l'appli elle-même est enregistrée pour s'ouvrir sans réseau. */
  horsLigne?: boolean | undefined;
  position?: PermissionState | undefined;
}

const JOUR_MS = 86_400_000;
const SAUVEGARDE_JOURS = 30;
const liste = (noms: string[]): string => [...new Set(noms)].join(', ');

const heureDite = (rando: Randonnee): string => (rando.heureDepart ?? '08:00').replace(/^0/, '').replace(':', ' h ');

function controlerDate(rando: Randonnee, etapes: Etape[], jour: string): Point {
  const p = { id: 'date', titre: 'Jour du départ', action: 'jour' as const };
  if (!rando.depart) return { ...p, etat: 'attention', texte: 'Pas choisi : la météo et les trains sont vérifiés comme si vous partiez aujourd’hui.' };
  if (etapes.at(-1)!.date < jour) return { ...p, etat: 'manque', texte: `Le ${formaterJour(rando.depart)} est passé : choisissez un nouveau jour.` };
  return { ...p, etat: 'bon', texte: `${formaterJour(rando.depart)}, à ${heureDite(rando)}.` };
}

function controlerDonnees(rando: Randonnee): Point {
  const p = { id: 'donnees', titre: 'Données du parcours', action: 'actualiser' as const };
  const manque = [
    ...rando.manques,
    !sansRelief(rando.profil) || rando.manques.includes('relief') ? '' : 'altitudes',
    rando.lieux ? '' : 'lieux et points d’eau', rando.sorties ? '' : 'échappatoires', rando.releves?.reseau ? '' : 'sentiers autour du tracé', rando.zones ? '' : 'zones réglementées', rando.gares ? '' : 'gares',
  ].filter(Boolean);
  if (manque.length) return { ...p, etat: 'manque', texte: `Pas encore lu : ${liste(manque)}.` };
  if (rando.profil.some((x) => x.alt === null)) return { ...p, etat: 'attention', texte: 'Altitudes inconnues par endroits : montées et durées sous-estimées.' };
  return { ...p, etat: 'bon', texte: 'Altitudes, eau, échappatoires, zones et gares enregistrées.' };
}

function controlerNuits(rando: Randonnee, etapes: Etape[], reglages: Reglages): Point {
  const p = { id: 'nuits', titre: 'Nuits et étapes', action: 'nuits' as const };
  const heures = etapes.reduce((s, e) => s + e.temps.heures, 0);
  const trop = etapes.filter((e) => e.temps.heures > reglages.heuresParJour + 0.01);
  if (etapes.length === 1) {
    if (trop.length) return { ...p, etat: 'manque', texte: `${formaterDuree(heures)} de marche d’une traite : choisissez vos nuits.` };
    const nuit = arriveeDeNuit(rando, etapes[0]!);
    return nuit
      ? { ...p, etat: 'attention', texte: nuit === 'court' ? 'Jour trop court pour arriver avant la nuit.' : `En partant à ${heureDite(rando)}, arrivée de nuit : partez plus tôt.`, action: 'jour' }
      : { ...p, etat: 'bon', texte: `Faisable dans la journée, ${formaterDuree(heures)} de marche.` };
  }
  const bivouacs = etapes.filter((e) => estBivouac(e)).map((e) => ({ km: formaterDistance(e.a), avis: avisBivouac(rando, e.a, reglages) }));
  const interdits = bivouacs.filter((b) => b.avis.etat === 'interdit');
  if (interdits.length) return { ...p, etat: 'manque', texte: `Bivouac interdit à ${liste(interdits.map((b) => b.km))} du départ : dormez ailleurs.` };
  const flous = bivouacs.filter((b) => b.avis.etat === 'verifier');
  const deNuit = etapes.filter((e) => arriveeDeNuit(rando, e) === 'court');
  const tard = etapes.filter((e) => arriveeDeNuit(rando, e) === 'tard');
  const soucis = [
    trop.length ? `Plus de ${reglages.heuresParJour} h de marche : ${liste(trop.map((e) => formaterJour(e.date)))}.` : '',
    deNuit.length ? `Jour trop court pour l’étape : ${liste(deNuit.map((e) => formaterJour(e.date)))}.` : '',
    tard.length ? `En partant à ${heureDite(rando)}, arrivée de nuit : ${liste(tard.map((e) => formaterJour(e.date)))}.` : '',
    flous.length ? `Règle du bivouac à vérifier à ${liste(flous.map((b) => b.km))} du départ.` : '',
  ].filter(Boolean);
  if (soucis.length) return { ...p, etat: 'attention', texte: soucis.join(' ') };
  return { ...p, etat: 'bon', texte: `${etapes.length - 1} nuit${etapes.length > 2 ? 's' : ''} prévue${etapes.length > 2 ? 's' : ''}.` };
}

/** Rien à dire quand aucune nuit ne se réserve. */
function controlerReservations(rando: Randonnee, reglages: Reglages): Point[] {
  const { faites, total, aFaire, decalees } = resumer(nuitees(rando, reglages));
  if (!total) return [];
  const p = { id: 'reservations', titre: 'Réservations', action: 'reservations' as const };
  const soucis = [
    ...decalees.map((n) => `${n.poi.nom} : ${n.decalage!}`),
    aFaire.length ? `Pas encore réservé : ${liste(aFaire.map((n) => n.poi.nom))}.` : '',
  ].filter(Boolean);
  return [soucis.length ? { ...p, etat: 'attention', texte: soucis.join(' ') } : { ...p, etat: 'bon', texte: `${faites} sur ${total}, au jour prévu.` }];
}

function controlerDifficulte(rando: Randonnee): Point {
  const p = { id: 'difficulte', titre: 'Difficulté du chemin', action: 'difficulte' as const };
  const d = rando.difficulte!;
  const total = longueur(rando.ligne);
  const durs = delicatsDevant(d, 0).filter(serieux);
  const max = niveauMax(d);
  const suite = ` ${direConnu(d, total)}`;
  if (durs.length) return { ...p, etat: 'attention', texte: `${durs.slice(0, 3).map((x) => `${nomDelicat(x)} au km ${(x.de / 1000).toFixed(1).replace('.', ',')}`).join(' ; ')}${durs.length > 3 ? ` ; et ${durs.length - 3} autres passages` : ''}.${suite}` };
  const dit = max ? `Au plus T${max}, ${NIVEAUX[max]!.nom}.` : 'Aucun passage délicat signalé.';
  return { ...p, etat: partConnue(d, total) < 0.5 ? 'attention' : 'bon', texte: dit + suite };
}

function controlerMeteo(rando: Randonnee, etapes: Etape[], jour: string, maintenant: number): Point {
  const p = { id: 'meteo', titre: 'Météo', action: 'actualiser' as const };
  const { meteo } = rando;
  if (!meteo) return { ...p, etat: 'manque', texte: 'Aucune prévision enregistrée.' };
  const reste = etapes.filter((e) => e.date >= jour);
  if (!reste.length) return { ...p, etat: 'attention', texte: 'À relire une fois le nouveau jour choisi.' };
  if (reste[0]!.date > ajouterJours(jour, 15)) return { ...p, etat: 'attention', texte: 'Trop tôt : la prévision ne dépasse pas 16 jours. À relire la veille.' };
  const age = vieille(meteo, maintenant);
  if (age) return { ...p, etat: 'manque', texte: `Prévision vieille de ${age} : à relire.` };
  // Dans un refuge gardé, le temps de la nuit importe peu.
  const dehors = (e: Etape) => e.id !== 'arrivee' && !rando.pois.some((x) => x.id === e.id && estGarde(x));
  const nuitDe = (e: Etape) => meteoNuit(meteo, e.date, e.a, altitudeA(rando.profil, e.a));
  const risques = reste.flatMap((e) => {
    const nuit = dehors(e) ? nuitDe(e) : null;
    const r = [...(e.prevision ? aSurveiller(e.prevision.jour) : []), ...(nuit ? risquesNuit(nuit).map((x) => `${x} la nuit`) : [])];
    return r.length ? [`${formaterJour(e.date)} : ${r.join(', ')}`] : [];
  });
  const sans = reste.filter((e) => !e.prevision).length;
  const partielles = reste.filter((e) => e.prevision && (e.prevision.incomplete || (dehors(e) && !nuitDe(e)))).length;
  const incertains = reste.some((e) => e.prevision && peuSure(meteo, e.date));
  const suite = `${sans ? ` Pas de prévision pour ${sans} jour${sans > 1 ? 's' : ''}.` : ''}${partielles ? ` Prévision incomplète pour ${partielles} jour${partielles > 1 ? 's' : ''} : un danger peut manquer.` : ''}${incertains ? ' Les derniers jours restent incertains.' : ''}`;
  if (risques.length) return { ...p, etat: 'attention', texte: `${risques.slice(0, 3).join(' ; ')}${risques.length > 3 ? ` ; et ${risques.length - 3} autres jours` : ''}.${suite}`, action: 'etapes' };
  return { ...p, etat: sans || partielles ? 'attention' : 'bon', texte: `${partielles ? '' : 'Aucun danger annoncé.'}${suite}`.trim() };
}

function controlerEau(rando: Randonnee, etapes: Etape[], reglages: Reglages): Point {
  const sec = plusLongSansEau(rando, etapes.at(-1)!.a, reglages);
  const besoin = litres(sec.heures, faitChaud(rando.meteo, etapes.map((e) => e.date)));
  const ou = `du km ${Math.round(sec.de / 1000)} au km ${Math.round(sec.a / 1000)}, ${formaterDuree(sec.heures)} de marche`;
  return besoin > MAX_LITRES
    ? { id: 'eau', titre: 'Eau', etat: 'attention', texte: `Pas d’eau connue ${ou} : trop pour tout porter. ${sec.village ? 'Prévoyez d’en demander dans les commerces en route.' : 'Trouvez où en reprendre avant de partir.'}`, action: 'lieux' }
    : { id: 'eau', titre: 'Eau', etat: 'bon', texte: `Au plus long, ${ecrireLitres(besoin)} à porter : ${ou} sans eau connue.` };
}

/** Dans l'ordre de `Desserte.trains`. */
const JOURS = ['en semaine', 'le samedi', 'le dimanche'] as const;
const rang = (date: string): 0 | 1 | 2 => ({ 0: 2, 6: 1 } as const)[new Date(`${date}T12:00:00Z`).getUTCDay() as 0 | 6] ?? 0;

/** Ce qui cloche avec la meilleure gare d'un bout, le jour où l'on y passe. */
function souciGare(g: Transport, cle: 'depart' | 'arrivee', date: string): string {
  if (sansTrain(g)) return `aucun train SNCF à ${g.nom}`;
  const { pied, vol, nonCalcule } = g[cle]!;
  if (g.desserte && !g.desserte.trains[rang(date)]) return `aucun train SNCF ${JOURS[rang(date)]} à ${g.nom}`;
  return pied === undefined && !nonCalcule ? `${g.nom} est à ${formaterDistance(vol)}, trop loin à pied` : '';
}

function controlerTrajet(rando: Randonnee, etapes: Etape[]): Point {
  const p = { id: 'trajet', titre: 'Venir et repartir', action: 'acces' as const };
  const boucle = distance(rando.ligne[0]!, rando.ligne.at(-1)!) < 1000;
  const aller = gareProche(rando, 'depart');
  const retour = gareProche(rando, boucle ? 'depart' : 'arrivee');
  const [debut, fin] = [etapes[0]!.date, etapes.at(-1)!.date];
  const sens = [
    { mot: 'Pour venir', g: aller, cle: 'depart' as const, date: debut },
    { mot: 'Pour repartir', g: retour, cle: boucle ? 'depart' as const : 'arrivee' as const, date: fin },
  ];
  const dits = sens.map(({ g, cle, date }) => (g ? souciGare(g, cle, date) : 'aucune gare connue à moins de 45 km'));
  const soucis = dits[0] && dits[0] === dits[1] ? [`Pour venir et repartir : ${dits[0]}.`] : dits.flatMap((s, i) => (s ? [`${sens[i]!.mot} : ${s}.`] : []));
  const d = (aller?.desserte ?? retour?.desserte);
  const hors = d && rando.depart && (debut < d.du || fin > d.au) ? ' Nombre de trains relevé à une autre période : vérifiez les horaires.' : '';
  if (soucis.length) return { ...p, etat: 'attention', texte: soucis.join(' ') + hors };
  return { ...p, etat: hors ? 'attention' : 'bon', texte: `${boucle ? aller!.nom : `${aller!.nom}, retour depuis ${retour!.nom}`}.${hors || ' Vérifiez l’horaire exact.'}` };
}

/** Routes, névés, passages isolés : un point chacun, le détail est dans « Le chemin ». */
const controlerChemin = (rando: Randonnee, etapes: Etape[], reglages: Reglages): Point[] =>
  vigilances(rando, etapes, reglages).map(({ id, titre, lignes, conseil }) => ({
    id: `vigilance-${id}`, titre, etat: 'attention', action: 'vigilance',
    texte: `${lignes.slice(0, 2).join(' ; ')}${lignes.length > 2 ? ` ; et ${lignes.length - 2} autres` : ''}. ${conseil}`,
  }));

function controlerEffort(etapes: Etape[], passe: Passe): Point[] {
  const dures = etapesTropDures(etapes, passe);
  if (!passe || !dures.length) return [];
  const pire = dures.reduce((m, e) => (effort(e.temps) > effort(m.temps) ? e : m));
  const dire = (x: { metres: number; plus: number }) => `${formaterDistance(x.metres)}, + ${Math.round(x.plus)} m`;
  return [{ id: 'effort', titre: 'Étape plus dure que d’habitude', etat: 'attention', action: 'nuits', texte: `${formaterJour(pire.date)} : ${dire(pire.temps)}. Votre plus grosse journée enregistrée : ${dire(passe.pire)}.${dures.length > 1 ? ` ${dures.length} étapes sont dans ce cas.` : ''}` }];
}

function controlerArgent(rando: Randonnee, reglages: Reglages): Point[] {
  const trajets = especes(rando, reglages);
  const pharmacie = derniereOccasion(rando.services, 'pharmacie', longueur(rando.ligne));
  if (!trajets.length && !pharmacie) return [];
  const [premier] = trajets;
  const textes = [
    premier && `${premier.prix ? `${euros(premier.prix)} en espèces` : 'Des espèces'} ${premier.ou ? `à retirer à ${premier.ou.nom}, km ${Math.round(premier.de / 1000)}` : 'à avoir dès le départ'}${premier.sansPrix.length ? ` (prix à demander : ${liste(premier.sansPrix)})` : ''}, sauf si le refuge prend la carte.`,
    pharmacie && (pharmacie.lieu ? `Dernière pharmacie avant longtemps : ${pharmacie.lieu.nom}, km ${Math.round(pharmacie.lieu.d / 1000)}.` : 'Pas de pharmacie connue avant longtemps : prenez vos médicaments avant de partir.'),
  ].filter(Boolean);
  return [{ id: 'argent', titre: 'Argent et pharmacie', etat: 'attention', action: 'argent', texte: textes.join(' ') }];
}

/** `sac` : affaires cochées, et total ; `passe` : ce que l'on a déjà marché. */
export function controler(rando: Randonnee, reglages: Reglages, tel: Telephone, sac: { faits: number; nombre: number }, jour: string, maintenant = Date.now(), alertes?: Connues, passe: Passe = null): Point[] {
  const etapes = etapesDe(rando, reglages);
  const { manquantes, sauvegarde, horsLigne, position } = tel;
  const points: Point[] = [
    manquantes === null
      ? { id: 'cartes', titre: 'Cartes hors ligne', etat: 'attente', texte: 'Vérification…' }
      : tel.tropGrand
        ? { id: 'cartes', titre: 'Cartes hors ligne', etat: 'manque', texte: 'Parcours trop grand pour être téléchargé : refaites la rando sur une portion plus courte.' }
      : manquantes
        ? { id: 'cartes', titre: 'Cartes hors ligne', etat: 'manque', texte: `Il manque ${manquantes} images : sans réseau, la carte aura des trous.`, action: 'cartes' }
        : { id: 'cartes', titre: 'Cartes hors ligne', etat: 'bon', texte: 'Toutes sur le téléphone.' },
    ...(horsLigne === false ? [{ id: 'appli', titre: 'Appli sans réseau', etat: 'manque' as const, texte: 'L’appli n’est pas encore enregistrée sur le téléphone : fermez-la et rouvrez-la une fois avec du réseau.' }] : []),
    controlerDonnees(rando),
    controlerDate(rando, etapes, jour),
    controlerNuits(rando, etapes, reglages),
    ...controlerEffort(etapes, passe),
    ...controlerReservations(rando, reglages),
    ...controlerArgent(rando, reglages),
    controlerMeteo(rando, etapes, jour, maintenant),
    ...(alertes ? avisAlertes(rando, etapes.at(-1)!.date, alertes, maintenant).map((p): Point => ({ ...p, action: 'alertes' })) : []),
    ...(rando.difficulte ? [controlerDifficulte(rando)] : []),
    ...controlerChemin(rando, etapes, reglages),
    ...(rando.lieux ? [controlerEau(rando, etapes, reglages)] : []),
    ...(rando.gares ? [controlerTrajet(rando, etapes)] : []),
    { id: 'sac', titre: 'Sac', etat: sac.faits < sac.nombre ? 'attention' : 'bon', texte: sac.faits < sac.nombre ? `${sac.nombre - sac.faits} affaires pas encore cochées sur ${sac.nombre}.` : 'Tout est coché.', action: 'sac' },
  ];
  if (position === 'granted') points.push({ id: 'gps', titre: 'GPS', etat: 'bon', texte: 'Autorisé.' });
  else if (position === 'denied') points.push({ id: 'gps', titre: 'GPS', etat: 'manque', texte: 'Refusé pour cette appli : autorisez la position dans les réglages du téléphone, puis revenez ici.' });
  else if (position) points.push({ id: 'gps', titre: 'GPS', etat: 'attention', texte: 'Pas encore essayé : autorisez la position maintenant plutôt qu’au départ.', action: 'gps' });
  if (sauvegarde !== undefined) {
    const jours = sauvegarde === null ? Infinity : (maintenant - sauvegarde) / JOUR_MS;
    const neuve = sauvegarde !== null && rando.creeLe > sauvegarde;
    points.push(jours > SAUVEGARDE_JOURS || neuve
      ? { id: 'sauvegarde', titre: 'Sauvegarde', etat: 'attention', texte: sauvegarde === null ? 'Jamais faite : un téléphone cassé ferait tout perdre.' : neuve ? 'Cette rando n’est pas dans la dernière sauvegarde.' : `Vieille de ${Math.floor(jours)} jours.`, action: 'sauvegarder' }
      : { id: 'sauvegarde', titre: 'Sauvegarde', etat: 'bon', texte: `Faite le ${new Date(sauvegarde!).toLocaleDateString('fr-FR')}.` });
  }
  return points;
}
