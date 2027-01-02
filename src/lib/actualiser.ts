// Avec réseau, avant de partir : refaire le relief manquant, les refuges et la météo.
import type { Randonnee } from '../types';
import { enregistrerRelief, garderBalises, garderSentiers, lireRandonnee, modifierRandonnee, reliefPresent } from './db';
import { calculerEstives, calculerGares, calculerLieux, calculerSommets, calculerSorties, calculerVoirie, calculerZones } from './calcul';
import { noter } from './erreurs';
import { estBivouac } from './etapes';
import { horsDeFrance, profilIgn } from './elevation';
import { pointsHauts, releverMeteo } from './meteo';
import { telechargerRelief } from './relief';
import { distance, longueur } from './geo';
import { sansRelief } from './temps';
import { direChangements, fusionner, portionDe, type Halte } from './ravitaillement';
import { achatsEtArrets, commercesLeLong, passagesCommerces, toutLeLong } from './sources/commerces';
import { reprendreContacts } from './sources/contacts';
import { balisesLeLong } from './sources/balises';
import { parkingsAuxBouts } from './sources/parkings';
import { difficulteLeLong } from './sources/sentiers';
import { vientDOsm } from './sources/overpass';
import { hebergementsLeLong } from './sources/logements';

export interface Actualisation {
  rando: Randonnee;
  /** Ce qui n'a pas pu être relu : l'ancienne version est gardée. */
  echecs: string[];
  /** Refuges choisis pour la nuit et qui ne sont plus proposés (fermés, détruits ou retirés). */
  retirees: string[];
}

/** Chaque donnée est enregistrée dès qu'elle arrive, et `surPartiel` prévenu : une seule réponse lente ne retient pas les autres. */
export async function actualiser(id: string, surPartiel?: (r: Randonnee) => void): Promise<Actualisation | null> {
  const avant = await lireRandonnee(id);
  if (!avant) return null;
  const reliefManquant = sansRelief(avant.profil);
  // Des trous restent quand le service des altitudes étrangères n'a pas répondu : on réessaie, sans rien perdre.
  const trous = (p: Randonnee['profil']) => p.filter((x) => x.alt === null).length;
  const relu = reliefManquant || trous(avant.profil) ? await profilIgn(avant.ligne).catch((e) => (noter('altitudes', e), null)) : null;
  const relief = relu && (reliefManquant || trous(relu) < trous(avant.profil)) ? relu : null;
  let retirees: string[] = [];

  /** Relue dans la même opération : la rando a pu changer pendant la requête. */
  const garder = async (faire: (actuelle: Randonnee, lu: number) => Partial<Randonnee>) => {
    const r = await modifierRandonnee(id, (actuelle) => faire(actuelle, Date.now()));
    if (r) surPartiel?.(r);
  };
  if (relief) await garder(() => ({ profil: relief }));

  const [pois, meteo, lieux, sorties, terrain, zones, gares, sommets, estives, voirie] = await Promise.allSettled([
    hebergementsLeLong(avant.ligne, avant.pois).then(async (lus) => {
      await garder((actuelle, lu) => {
        // Ceux d'OpenStreetMap sont lus à part, avec les commerces ; les bivouacs viennent de l'utilisateur.
        const tous = [...reprendreContacts(lus.pois, actuelle.pois), ...actuelle.pois.filter((p) => vientDOsm(p) || estBivouac(p))].sort((a, b) => a.d - b.d);
        const restants = new Set(tous.map((p) => p.id));
        retirees = actuelle.pois.filter((p) => actuelle.nuits.includes(p.id) && !restants.has(p.id)).map((p) => p.nom);
        return {
          pois: tous, nuits: actuelle.nuits.filter((n) => restants.has(n)),
          releves: { ...actuelle.releves, refuges: lu, ...(lus.ignLu ? { logements: lu } : {}) },
        };
      });
      return lus.ignLu;
    }),
    releverMeteo(pointsHauts(avant.ligne, relief ?? avant.profil)).then((v) => garder(() => ({ meteo: v }))),
    calculerLieux(avant.ligne).then((v) => garder(({ lieux: anciens = [], releves }, lu) => ({ lieux: [...v, ...anciens.filter(vientDOsm)].sort((a, b) => a.d - b.d), releves: { ...releves, lieux: lu } }))),
    calculerSorties(avant.ligne).then(async ({ sorties: v, sentiers }) => {
      await garder(({ releves }, lu) => ({ sorties: v, releves: { ...releves, sorties: lu } }));
      // Plus de place : les échappatoires, elles, sont bien lues.
      if (await garderSentiers(id, sentiers).catch((e) => (noter('sentiers', e), false))) await garder(({ releves }, lu) => ({ releves: { ...releves, reseau: lu } }));
    }),
    // Le terrain ne change pas : on garde la date du premier téléchargement.
    telechargerRelief(avant.ligne, reliefPresent, enregistrerRelief).then(() => garder(({ releves }, lu) => ({ releves: { ...releves, relief: releves?.relief ?? lu } }))),
    calculerZones(avant.ligne).then((v) => garder(({ releves }, lu) => ({ zones: v, releves: { ...releves, zones: lu } }))),
    calculerGares(avant.ligne).then((v) => garder(({ releves }, lu) => ({ gares: v, releves: { ...releves, gares: lu } }))),
    calculerSommets(avant.ligne).then((v) => garder(() => ({ sommets: v }))),
    calculerEstives(avant.ligne).then((v) => garder(({ releves }, lu) => ({ estives: v, releves: { ...releves, estives: lu } }))),
    calculerVoirie(avant.ligne).then((v) => garder(({ releves }, lu) => ({ voirie: v, releves: { ...releves, voirie: lu } }))),
  ]);

  for (const r of [pois, meteo, lieux, sorties, terrain, zones, gares, sommets, estives, voirie]) if (r.status === 'rejected') noter('actualiser', r.reason);
  const echecs: string[] = [];
  if (!relief && reliefManquant) echecs.push('relief');
  if (pois.status === 'rejected') echecs.push('refuges');
  else if (!pois.value) echecs.push('gîtes et campings');
  if (meteo.status === 'rejected') echecs.push('météo');
  if (lieux.status === 'rejected') echecs.push('lieux à voir');
  if (sorties.status === 'rejected') echecs.push('échappatoires');
  if (terrain.status === 'rejected') echecs.push('relief 3D');
  if (zones.status === 'rejected') echecs.push('zones réglementées');
  if (gares.status === 'rejected') echecs.push('gares');
  if (sommets.status === 'rejected') echecs.push('sommets');
  if (estives.status === 'rejected') echecs.push('alpages');
  if (voirie.status === 'rejected') echecs.push('routes');

  const rando = await modifierRandonnee(id, (actuelle) => ({
    manques: actuelle.manques.filter((m) => echecs.includes(m)),
    // Randos préparées avant que les deux passages d'un aller-retour ne soient comptés.
    ...(actuelle.commerces ? { commerces: passagesCommerces(actuelle.ligne, actuelle.commerces) } : {}),
  }));
  return rando ? { rando, echecs, retirees } : null;
}

/** À part : les serveurs d'OpenStreetMap peuvent demander une minute, le reste n'a pas à attendre. */
export async function actualiserCommerces(id: string): Promise<Randonnee | null> {
  const avant = await lireRandonnee(id);
  if (!avant) return null;
  // Dans le doute, la demande la plus légère : commerces, arrêts de car, eau et contacts.
  if (!(await horsDeFrance(avant.ligne).catch((e) => (noter('pays du parcours', e), false)))) {
    const { commerces, services, arrets, eaux, avecContacts } = await achatsEtArrets(avant.ligne);
    return (await modifierRandonnee(id, ({ releves, pois, lieux }) => ({
      commerces, services, arrets,
      // Même avant la liste de l'IGN : `releves.lieux` dit si celle-ci a été lue.
      ...(lieux || eaux.length ? { lieux: [...(lieux ?? []).filter((l) => !vientDOsm(l)), ...eaux].sort((a, b) => a.d - b.d) } : {}),
      pois: avecContacts(pois), releves: { ...releves, commerces: Date.now(), contacts: Date.now() } }))) ?? null;
  }
  const lu = await toutLeLong(avant.ligne);
  return (await modifierRandonnee(id, (r) => {
    const autres = r.pois.filter((p) => !vientDOsm(p));
    // Le même refuge que celui de refuges.info, mieux décrit là-bas.
    const pois = [...autres, ...lu.pois.filter((p) => !autres.some((x) => x.type === 'refuge' && !estBivouac(x) && distance(x.position, p.position) < 200))].sort((a, b) => a.d - b.d);
    const restants = new Set(pois.map((p) => p.id));
    return {
      commerces: lu.commerces, services: lu.services, arrets: lu.arrets, pois, nuits: r.nuits.filter((n) => restants.has(n)),
      lieux: [...(r.lieux ?? []).filter((l) => !vientDOsm(l)), ...lu.lieux].sort((a, b) => a.d - b.d),
      releves: { ...r.releves, commerces: Date.now(), contacts: Date.now() },
    };
  })) ?? null;
}

/** À part aussi : une seconde demande au même service, une fois la première finie. */
export async function actualiserDifficulte(id: string): Promise<Randonnee | null> {
  const avant = await lireRandonnee(id);
  if (!avant) return null;
  const difficulte = await difficulteLeLong(avant.ligne);
  return (await modifierRandonnee(id, ({ releves }) => ({ difficulte, releves: { ...releves, sentiers: Date.now() } }))) ?? null;
}

export async function actualiserParkings(id: string): Promise<Randonnee | null> {
  const avant = await lireRandonnee(id);
  if (!avant) return null;
  const parkings = await parkingsAuxBouts(avant.ligne);
  return (await modifierRandonnee(id, ({ releves }) => ({ parkings, releves: { ...releves, parkings: Date.now() } }))) ?? null;
}

/** Les itinéraires balisés autour du tracé, pour la carte sans réseau. */
export async function actualiserBalises(id: string): Promise<Randonnee | null> {
  const avant = await lireRandonnee(id);
  if (!avant || !(await garderBalises(id, await balisesLeLong(avant.ligne)))) return null;
  return (await modifierRandonnee(id, ({ releves }) => ({ releves: { ...releves, balises: Date.now() } }))) ?? null;
}

/** Relit les commerces d'un seul village. */
export async function revoirVillage(id: string, h: Halte): Promise<{ rando: Randonnee; texte: string } | null> {
  const avant = await lireRandonnee(id);
  if (!avant) return null;
  const { de, a } = portionDe(h, longueur(avant.ligne));
  const lus = await commercesLeLong(avant.ligne, { de, a });
  const rando = await modifierRandonnee(id, ({ commerces = [] }) => ({ commerces: fusionner(commerces, lus, de, a, Date.now()) }));
  return rando ? { rando, texte: direChangements(avant.commerces?.filter((c) => (c.d >= de && c.d <= a) || lus.some((l) => l.id === c.id)) ?? [], lus) } : null;
}
