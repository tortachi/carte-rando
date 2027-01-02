/** Position au format GeoJSON : [longitude, latitude]. */
export type Position = [number, number];

export interface PointProfil {
  /** Distance depuis le départ, en mètres. */
  d: number;
  alt: number | null;
}

export type TypePoi = 'refuge' | 'eau';

export interface Poi {
  id: string;
  nom: string;
  type: TypePoi;
  detail: string;
  position: Position;
  lien?: string;
  /** Détails de la fiche refuges.info, gardés pour être lus sans réseau. */
  fiche?: Fiche;
}

/** Ce qu'OpenStreetMap sait d'un hébergement venu d'une autre source. */
export interface ContactOsm {
  /** Nom dans OpenStreetMap : montré, pour repérer un mauvais rapprochement. */
  nom: string;
  tel?: string;
  site?: string;
  horaires?: string;
  majLe?: string;
}

export interface Fiche {
  acces?: string;
  remarque?: string;
  contact?: string;
  equipements: string[];
  telephones: string[];
  osm?: ContactOsm;
  /** Dernière modification de la fiche (AAAA-MM-JJ). */
  majLe?: string;
}

export interface MeteoJour {
  /** AAAA-MM-JJ, à l'heure locale du lieu. */
  date: string;
  /** Code météo de l'OMM. */
  code: number | null;
  tmin: number | null;
  tmax: number | null;
  /** Pluie et neige fondue, en mm. */
  pluie: number | null;
  /** Probabilité de précipitations, en %. */
  proba: number | null;
  /** Rafales maximales, en km/h. */
  rafales: number | null;
  /** Première et dernière heure d'orage du jour, à l'heure du lieu. */
  orage?: { de: number; a: number };
  /** Neige fraîche, en cm. */
  neige?: number | null;
  /** Température ressentie la plus basse, vent compris. */
  ressenti?: number | null;
  /** Indice UV le plus fort. */
  uv?: number | null;
  /** Altitude la plus basse où il gèle entre 8 h et 18 h. */
  zero?: number | null;
  /** Seulement les premiers jours : plus tard, l'heure n'est plus fiable. */
  heures?: MeteoHeures;
  /** De 20 h ce jour-là à 8 h le lendemain ; absente si la prévision s'arrête avant. */
  nuit?: MeteoNuit;
}

/** Vingt-quatre valeurs par ligne : la première va de minuit à 1 h. */
export type MeteoHeures = Record<'code' | 't' | 'ressenti' | 'pluie' | 'neige' | 'proba' | 'rafales' | 'uv', (number | null)[]>;

export interface MeteoNuit {
  tmin: number;
  pluie: number;
  rafales: number;
  orage: boolean;
}

/** Prévision en un point haut du parcours. */
export interface PointMeteo {
  d: number;
  alt: number;
  position: Position;
  jours: MeteoJour[];
}

export interface Meteo {
  releveLe: number;
  points: PointMeteo[];
}

export interface PoiSurTrace extends Poi {
  /** Distance le long du tracé, en mètres. */
  d: number;
  /** Distance entre le point et le tracé, en mètres. */
  ecart: number;
}

export type CategorieLieu = 'vue' | 'nature' | 'patrimoine' | 'passage' | 'eau';

/** Lieu de la BD TOPO de l'IGN. */
export interface Lieu {
  id: string;
  nom: string;
  categorie: CategorieLieu;
  nature: string;
  position: Position;
  d: number;
  ecart: number;
  /** Importance 1 à 3 sur 6 selon l'IGN. */
  remarquable?: boolean;
  /** Eau : dite bonne ou mauvaise à boire dans OpenStreetMap ; absent si personne ne le dit. */
  potable?: boolean;
  /** Dernière modification par l'IGN (AAAA-MM-JJ). */
  majLe?: string;
  /** Précision de la position, en mètres. */
  precision?: number;
}

/** Magasin ou restaurant d'OpenStreetMap. */
export interface Commerce {
  id: string;
  nom: string;
  type: 'courses' | 'pain' | 'repas';
  /** « épicerie », « boulangerie »… */
  nature: string;
  position: Position;
  d: number;
  ecart: number;
  /** Tels qu'écrits dans OpenStreetMap : « Mo-Sa 08:00-12:00 ». */
  horaires?: string;
  tel?: string;
  /** Dernier contrôle ou dernière modification (AAAA-MM-JJ). */
  majLe?: string;
  /** Relu à part, avec son village, après la lecture de tout le parcours. */
  verifieLe?: number;
}

/** Gare, arrêt de car ou embarcadère. */
export interface Transport {
  id: string;
  nom: string;
  type: 'train' | 'car' | 'bateau';
  position: Position;
  d: number;
  ecart: number;
  /** Parmi les plus proches d'un bout du parcours : à vol d'oiseau, et à pied si c'est possible, en mètres. */
  depart?: AccesBout;
  arrivee?: AccesBout;
  /** Desservi en saison seulement. */
  saisonnier?: boolean;
  /** Absente si les horaires de cette gare ne sont pas connus. */
  desserte?: Desserte;
  majLe?: string;
}

/** Départs SNCF par jour, moyenne de la période `du`–`au`. */
export interface Desserte {
  trains: [semaine: number, samedi: number, dimanche: number];
  cars: number;
  /** Dernier train en semaine, en minutes depuis minuit. */
  dernier?: number;
  du: string;
  au: string;
}

export interface AccesBout {
  vol: number;
  pied?: number;
  /** Le chemin à pied n'a pas pu être calculé : ni oui, ni non. */
  nonCalcule?: boolean;
}

export type Motif = 'ferme' | 'horaires' | 'absent' | 'autre';

/** Erreur constatée sur place, à partager avec OpenStreetMap. */
export interface Signalement {
  /** Identifiant du commerce. */
  commerce: string;
  nom: string;
  nature: string;
  position: Position;
  motif: Motif;
  texte?: string;
  le: string;
  envoye?: boolean;
}

export type TypeRepere = 'bivouac' | 'eau' | 'sec' | 'danger' | 'beau' | 'note';

/** Point posé par l'utilisateur. */
export interface Repere {
  id: string;
  type: TypeRepere;
  note?: string;
  position: Position;
  /** Endroit du parcours le plus proche, en mètres depuis le départ, et distance jusqu'à lui. */
  d: number;
  ecart: number;
  /** Moment où il a été posé. */
  le: number;
}

/** Chemin le plus rapide pour quitter le parcours et rejoindre une route. */
export interface Sortie {
  id: string;
  /** Où quitter le tracé, en mètres depuis le départ. */
  d: number;
  route: string;
  metres: number;
  plus: number;
  moins: number;
  trace: Position[];
}

/** Moment où chaque donnée a été lue chez son producteur. */
export interface Releves {
  refuges?: number;
  /** Gîtes, campings et refuges gardés de l'IGN. */
  logements?: number;
  commerces?: number;
  lieux?: number;
  sorties?: number;
  relief?: number;
  cartes?: number | undefined;
  zones?: number;
  gares?: number;
  /** Téléphones et horaires des hébergements dans OpenStreetMap. */
  contacts?: number;
  /** Difficulté des sentiers. */
  sentiers?: number;
  parkings?: number;
  estives?: number;
  /** Routes marchées et routes d'accès fermées l'hiver. */
  voirie?: number;
  /** Sentiers autour du parcours, gardés pour le rejoindre sans réseau. */
  reseau?: number | undefined;
  /** Itinéraires balisés autour du parcours, gardés pour la carte. */
  balises?: number | undefined;
}

/** Un tracé d'un fichier GPX. */
export interface Troncon {
  nom: string;
  ligne: Position[];
  altitudes?: (number | null)[] | undefined;
  /** Heure du premier point, si la trace a été enregistrée en marchant (ms). */
  debut?: number | undefined;
  /** Heure de chaque point (ms), quand le fichier la donne presque partout. */
  heures?: (number | null)[] | undefined;
}

export interface Trace {
  nom: string;
  source: 'ign' | 'waymarked' | 'gpx' | 'dessin';
  /** Portions continues, la plus longue en premier. */
  morceaux: Position[][];
  /** Altitudes du premier morceau, quand le fichier GPX les fournit. */
  altitudes?: (number | null)[] | undefined;
  /** Heures du premier morceau : la rando a déjà été marchée. */
  heures?: (number | null)[] | undefined;
  /** Tous les tracés du ou des fichiers, dans leur ordre, s'il y en a plusieurs : on choisit lesquels réunir. */
  troncons?: Troncon[] | undefined;
  /** Points isolés du fichier GPX : ils deviennent des repères. */
  points?: { position: Position; type: TypeRepere; note: string }[];
  /** Référence OpenStreetMap de l'itinéraire, par exemple « GR 55 ». */
  ref?: string;
  /** Dernière modification chez le producteur (AAAA-MM-JJ). */
  majLe?: string;
  /** Jour de départ écrit dans un lien reçu (AAAA-MM-JJ). */
  depart?: string;
}

export interface Tuile {
  x: number;
  y: number;
  z: number;
}

export interface Randonnee {
  id: string;
  nom: string;
  creeLe: number;
  ligne: Position[];
  profil: PointProfil[];
  pois: PoiSurTrace[];
  /** Identifiants des refuges choisis pour dormir. */
  /** Refuges où dormir ; un refuge présent deux fois compte deux nuits, donc un jour de repos sur place. */
  nuits: string[];
  /** Données qui n'ont pas pu être obtenues à la création. */
  manques: string[];
  /** Vrai quand toutes les cartes du parcours sont sur le téléphone. */
  cartes?: boolean | undefined;
  /** Jour du départ (AAAA-MM-JJ). */
  depart?: string | undefined;
  meteo?: Meteo;
  /** Numéro du GR, quand le parcours en suit un. */
  gr?: string;
  lieux?: Lieu[];
  sorties?: Sortie[];
  /** Sommets nommés à 20 km à la ronde ; absent tant qu'ils n'ont pas été lus. */
  sommets?: Sommet[];
  releves?: Releves;
  /** Calculées sur le téléphone, d'après son relief. */
  pentes?: Pentes;
  zones?: Zone[];
  commerces?: Commerce[];
  signalements?: Signalement[];
  /** Pour ranger ses randos : « À faire », « Faite »… ou un mot à soi. */
  etiquettes?: string[] | undefined;
  /** Points posés par l'utilisateur, dans l'ordre de marche. */
  reperes?: Repere[];
  /** Lue dans OpenStreetMap ; absente tant qu'elle ne l'a pas été. */
  difficulte?: Difficulte;
  /** Niveau des rivières, relu souvent. */
  rivieres?: Rivieres;
  reservations?: Reservation[];
  parkings?: { depart: Parking[]; arrivee: Parking[] };
  /** Alpages et landes pâturées traversés, en mètres depuis le départ. */
  estives?: { de: number; a: number }[];
  /** Un proche appellera les secours à partir de cet instant (ms), sans nouvelles. */
  prevenu?: number | undefined;
  /** Gares et embarcadères de l'IGN ; arrêts d'OpenStreetMap, lus avec les commerces. */
  gares?: Transport[];
  arrets?: Transport[];
  /** Distributeurs et pharmacies d'OpenStreetMap, lus avec les commerces. */
  services?: Service[];
  voirie?: Voirie;
  /** Itinéraires par le bas, préparés d'avance pour certaines étapes. */
  plansB?: PlanB[];
  origine?: { source: Trace['source']; majLe?: string };
  /** Heure de départ de chaque étape (HH:MM). */
  heureDepart?: string;
  /** Affaires déjà dans le sac, et celles ajoutées à la main. */
  sac?: string[];
  sacPerso?: string[];
  /** Budget, poids et note d'une version précédente : gardés tels quels, jamais dans un partage. */
  perso?: unknown;
}

/** Passage où le sentier demande plus que de marcher. */
export interface Delicat {
  type: 'sentier' | 'via' | 'cable' | 'echelle' | 'gue' | 'flou' | 'ferme';
  de: number;
  a: number;
  position: Position;
  /** Pour un sentier : 3 à 6 sur l'échelle du Club alpin suisse. */
  niveau?: number;
}

export interface Difficulte {
  passages: Delicat[];
  /** Mètres du parcours à chaque niveau, de T1 à T6 ; le reste n'est pas renseigné. */
  metres: number[];
}

/** Distributeur de billets ou pharmacie. */
export interface Service {
  id: string;
  type: 'distributeur' | 'pharmacie';
  nom: string;
  position: Position;
  d: number;
  ecart: number;
  horaires?: string;
}

/** Ce que l'IGN dit des routes, le long du parcours et pour y venir. */
export interface Voirie {
  /** Parties marchées sur une route passante, hors agglomération. */
  routes: { de: number; a: number; nom: string }[];
  /** Parties réservées aux ayants droit. */
  prives: { de: number; a: number }[];
  /** Routes fermées une partie de l'année, près des deux bouts du parcours. */
  hiver: { bout: 'depart' | 'arrivee'; nom: string; periode: string; vol: number; position: Position }[];
}

/** Autre chemin pour une étape, plus bas que le parcours. */
export interface PlanB {
  de: number;
  a: number;
  ligne: Position[];
  metres: number;
  plus: number;
  heures: number;
  haut: number;
  /** Point le plus haut du parcours prévu, sur la même partie. */
  hautPrevu: number;
}

/** Station de mesure près du parcours. */
export interface Riviere {
  id: string;
  nom: string;
  cours: string;
  /** Débit en litres par seconde, ou hauteur en millimètres. */
  grandeur: 'debit' | 'hauteur';
  position: Position;
  d: number;
  ecart: number;
  le: number;
  valeur: number;
  /** Vingt-quatre heures plus tôt. */
  hier: number | null;
  /** Médiane des trente derniers jours. */
  habituel: number | null;
}
export interface Rivieres {
  luLe: number;
  stations: Riviere[];
}

/** Réservation d'une nuit, tenue à la main. */
export interface Reservation {
  /** Identifiant du refuge. */
  nuit: string;
  etat: 'appeler' | 'attente' | 'reserve' | 'paye' | 'inutile';
  /** Première nuit (AAAA-MM-JJ) et nombre de nuits, tels que réservés. */
  date?: string;
  nuits?: number;
  /** En euros. */
  prix?: number;
  /** Le refuge prend la carte bancaire : pas d'espèces à prévoir. */
  carte?: boolean;
  note?: string;
}

/** Parking près d'un bout du parcours. */
export interface Parking {
  id: string;
  nom: string;
  position: Position;
  /** Distance au bout du parcours, à vol d'oiseau. */
  vol: number;
  places?: number;
  /** Absent : OpenStreetMap ne le dit pas. */
  payant?: boolean;
  /** Durée maximale, telle qu'écrite dans OpenStreetMap. */
  limite?: string;
}

export interface Sommet {
  nom: string;
  position: Position;
  alt: number;
  /** Importance selon l'IGN : 1, la plus grande. */
  rang: number;
}

/** Espace protégé traversé. */
export interface Zone {
  /** Identifiant national de l'espace (INPN). */
  id: string;
  nom: string;
  type: 'parc' | 'integrale' | 'reserve' | 'biologique' | 'faune' | 'biotope';
  passages: { de: number; a: number; entree: Position }[];
  /** Dernière modification officielle connue. */
  majLe?: string;
}

export interface Pente {
  /** Sur une pente raide, ou au pied. */
  type: 'sur' | 'dessous';
  de: number;
  a: number;
  /** Inclinaison la plus forte, et azimut vers lequel elle descend, en degrés. */
  degres: number;
  versant: number;
}

export interface Pentes {
  passages: Pente[];
  /** Part du parcours dont le relief est connu, de 0 à 1. */
  couverture: number;
}

/** Plusieurs jours, une journée, ou tout. */
export type DureeCherchee = 'longue' | 'courte' | 'toutes';

export interface Reglages {
  /** Écart au tracé à partir duquel on est dit hors du tracé, en mètres. */
  seuilM: number;
  vitesseKmh: number;
  /** Dénivelé positif gravi en une heure, en mètres. */
  monteeMh: number;
  /** Durée de marche visée par jour, sans les pauses. */
  heuresParJour: number;
  /** Dormir sous la tente : campings et bivouacs proposés avant les refuges. */
  tente: boolean;
  /** Nourriture par personne et par jour, en grammes. */
  nourritureG: number;
  /** Repas du soir et petit-déjeuner pris dans les refuges gardés où l'on dort. */
  repasRefuge: boolean;
  /** Randos montrées par la recherche. */
  duree: DureeCherchee;
  /** Taille du texte : 1, 1,15 ou 1,3. */
  texte: number;
  /** Couleurs les plus contrastées, pour lire en plein soleil. */
  soleil: boolean;
}

export const REGLAGES_PAR_DEFAUT: Reglages = {
  seuilM: 30,
  vitesseKmh: 3,
  monteeMh: 400,
  heuresParJour: 6,
  tente: false,
  nourritureG: 700,
  repasRefuge: true,
  duree: 'longue',
  texte: 1,
  soleil: false,
};

/** Ce qu'un calcul lit d'une rando, et rien d'autre. */
export type Parties<K extends keyof Randonnee> = { [P in keyof Pick<Randonnee, K>]: Randonnee[P] | (Record<never, never> extends Pick<Randonnee, P> ? undefined : never) };
/** Tous les champs lus par un calcul, facultatifs compris : en oublier un laisserait un ancien résultat à l'écran. */
export type Complet<F extends (rando: never, ...reste: never[]) => unknown> = { [P in keyof Required<Parameters<F>[0]>]: Parameters<F>[0][P] };
