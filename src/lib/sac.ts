// Liste du sac, déduite de la rando : nuits, saison, altitude, météo et eau.
import type { Parties, Randonnee, Reglages } from '../types';
import { estCamping, estGarde, etapesDe } from './etapes';
import { ecrireLitres, faitChaud, litres, MAX_LITRES, plusLongSansEau } from './eau';
import { plusLongSansCourses } from './ravitaillement';
import { encoreLa } from './signalements';
import { aSurveiller } from './meteo';
import { longueurPentes } from './pentes';
import { formaterDistance, formaterDuree } from './temps';

const TROPIQUE = 23.5;

export interface Affaire {
  id: string;
  nom: string;
  /** Pourquoi elle est dans la liste, quand ce n'est pas évident. */
  raison?: string;
}
export interface Rayon {
  titre: string;
  affaires: Affaire[];
}

export function preparerSac(rando: Parties<'pois' | 'lieux' | 'commerces' | 'signalements' | 'nuits' | 'profil' | 'meteo' | 'pentes' | 'depart' | 'ligne'>, reglages: Reglages): { rayons: Rayon[]; meteoConnue: boolean } {
  const etapes = etapesDe(rando, reglages);
  const total = etapes.at(-1)!.a;
  const nuits = rando.pois.filter((p) => rando.nuits.includes(p.id) && p.type === 'refuge');
  const sansCourses = rando.commerces && plusLongSansCourses(encoreLa(rando.commerces, rando.signalements), total);
  const sansGardien = nuits.filter((p) => !estGarde(p));
  const jours = etapes.flatMap((e) => (e.prevision ? [e.prevision.jour] : []));
  // Au sud de l'équateur, les saisons sont inversées ; sous les tropiques, la neige ne tient pas.
  const latitude = rando.ligne[0]![1];
  const calendrier = Number(etapes[0]!.date.slice(5, 7));
  const mois = latitude < 0 ? ((calendrier + 5) % 12) + 1 : calendrier;
  const haut = rando.profil.reduce((m, p) => Math.max(m, p.alt ?? 0), 0);

  const risques = new Set(jours.flatMap(aSurveiller));
  const froidSaison = mois >= 10 || mois <= 4;
  const neigeSaison = Math.abs(latitude) > TROPIQUE && haut > 1800 && (mois >= 11 || mois <= 5);
  // Sans prévision pour tous les jours, la saison compte aussi.
  const meteoConnue = jours.length === etapes.length;
  const neige = risques.has('neige') || neigeSaison;
  const froid = risques.has('gel') || neige || (!meteoConnue && (froidSaison || haut > 2200));
  const pluie = jours.some((j) => (j.pluie ?? 0) >= 2 || (j.proba ?? 0) >= 50);
  const chaud = jours.some((j) => (j.tmax ?? 0) >= 22) || (!meteoConnue && mois >= 6 && mois <= 9);
  const raide = rando.pentes ? longueurPentes(rando.pentes, 'sur') + longueurPentes(rando.pentes, 'dessous') : 0;
  const sec = plusLongSansEau(rando, total, reglages);
  const chaleur = faitChaud(rando.meteo, etapes.map((e) => e.date));
  const besoin = litres(sec.heures, chaleur);

  const liste = (...x: (Affaire | false)[]) => x.filter((a): a is Affaire => a !== false);
  const a = (id: string, nom: string, raison?: string): Affaire => ({ id, nom, ...(raison ? { raison } : {}) });
  const rayons: Rayon[] = [
    {
      titre: 'Sécurité',
      affaires: liste(
        a('carte', 'Carte papier et fiche imprimée'),
        a('telephone', 'Téléphone chargé et batterie externe', etapes.length > 1 ? `${etapes.length} jours : mode avion en marchant, GPS seulement pour se situer` : 'GPS seulement pour se situer'),
        a('secours', 'Trousse de secours et pansements'),
        a('survie', 'Couverture de survie et sifflet'),
        a('lampe', 'Lampe frontale'),
        neige && a('avalanche', 'Détecteur (DVA), pelle et sonde, si le terrain est enneigé', `${risques.has('neige') ? 'neige annoncée' : `neige possible à ${Math.round(haut)} m en cette saison`}${raide > 0 ? `, ${formaterDistance(raide)} sur ou sous des pentes raides` : ''}`),
        neige && a('crampons', 'Raquettes ou crampons, bâtons'),
      ),
    },
    {
      titre: 'Eau et repas',
      affaires: liste(
        a('eau', besoin > MAX_LITRES ? `Eau : ${MAX_LITRES} litres, et un endroit où en reprendre` : `Eau : ${ecrireLitres(Math.max(1.5, besoin))}`,
          `jusqu’à ${formaterDuree(sec.heures)} de marche sans eau connue (${formaterDistance(sec.a - sec.de)})${sec.village ? ', mais des commerces où en demander' : ''}${chaleur ? ' ; chaleur annoncée' : ' ; le double s’il fait chaud'}`),
        a('traitement', 'Pastilles ou filtre pour l’eau', 'potabilité des sources non garantie'),
        a('repas', 'Pique-niques et encas', sansCourses ? `jusqu’à ${formaterDistance(sansCourses.a - sansCourses.de)} sans magasin connu` : undefined),
        sansGardien.length > 0 && a('rechaud', 'Réchaud, popote et repas du soir', `sans gardien : ${sansGardien.map((p) => p.nom).join(', ')}`),
        a('dechets', 'Sac pour remporter ses déchets'),
      ),
    },
    {
      titre: 'Vêtements',
      affaires: liste(
        a('chaussures', 'Chaussures de marche'),
        a('pluie', 'Veste imperméable', risques.has('vent fort') ? 'vent fort annoncé' : undefined),
        pluie && a('housse', 'Surpantalon et housse de sac', 'pluie annoncée'),
        a('polaire', 'Couche chaude'),
        froid && a('gants', 'Gants, bonnet et sous-couche', risques.has('gel') ? 'gel annoncé' : 'froid possible'),
        neige && a('guetres', 'Guêtres'),
        (chaud || neige || haut > 1500) && a('soleil', 'Lunettes, crème solaire et chapeau'),
        nuits.length > 0 && a('rechange', 'Rechange et affaires de toilette'),
      ),
    },
    {
      titre: 'Nuits',
      affaires: liste(
        nuits.length > sansGardien.length && a('drap', 'Drap de sac', 'souvent demandé en refuge gardé'),
        nuits.length > sansGardien.length && a('bouchons', 'Bouchons d’oreilles'),
        nuits.some(estCamping) && a('tente', 'Tente', `nuit sous la tente : ${nuits.filter(estCamping).map((p) => p.nom).join(', ')}`),
        sansGardien.length > 0 && a('couchage', 'Sac de couchage et matelas', 'nuit sans gardien'),
      ),
    },
    {
      titre: 'Papiers',
      affaires: liste(
        a('papiers', 'Carte d’identité, carte Vitale, assurance secours'),
        a('argent', 'Espèces', nuits.length > 0 ? 'tous les refuges ne prennent pas la carte' : undefined),
        nuits.length > sansGardien.length && a('reservations', 'Réservations confirmées'),
      ),
    },
  ];
  return { rayons: rayons.filter((r) => r.affaires.length), meteoConnue };
}

/** Affaires cochées, ajouts compris. */
export function compterSac(rando: Randonnee, reglages: Reglages): { faits: number; nombre: number } {
  const ids = [...preparerSac(rando, reglages).rayons.flatMap((r) => r.affaires.map((x) => x.id)), ...(rando.sacPerso ?? []).map((nom) => `perso:${nom}`)];
  return { faits: ids.filter((id) => rando.sac?.includes(id)).length, nombre: ids.length };
}
