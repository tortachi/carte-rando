// Carte Leaflet dont les tuiles sont lues d'abord dans IndexedDB (leaflet.offline).
import { noterDans } from '../lib/erreurs';
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { tileLayerOffline } from 'leaflet.offline';
import 'leaflet/dist/leaflet.css';
import { FONDS_EN_LIGNE, SENTIERS, SIGNES_TRANSPORT, type CalqueId, type ChoixCalques } from '../lib/calques';
import { direItineraires, lignesDe, type BalisesGardees } from '../lib/balises';
import { suivreBoussole, tour } from '../lib/boussole';
import { dessinerPour } from '../lib/demander';
import { relaisEspagnol } from '../lib/espagne';
import { imageSuisse } from '../lib/suisse';
import type { PhotoAffichee } from '../hooks/useCarnet';
import { CALQUE_PENTES, CALQUE_RELIEF, type Fond } from '../lib/fonds';
import { agrandirParent, grain } from '../lib/finesse';
import { eclaircir } from '../lib/eclaircir';
import { extraire } from '../lib/geo';
import { cleTuile } from '../lib/tiles';
import type { Dessin } from '../lib/dessin';
import type { Vue } from '../lib/ensemble';
import type { Releve } from '../lib/gps';
import { estCamping } from '../lib/etapes';
import { estRetour, nomLieu } from '../lib/passages';
import { CATEGORIES, nomRoute, provenance, tari } from '../lib/lieux';
import { nomDelicat, NIVEAUX, TYPES_DELICAT } from '../lib/difficulte';
import { decrirePente } from '../lib/pentes';
import { nomRepere, TYPES_REPERE } from '../lib/reperes';
import { direHoraires, SIGNES } from '../lib/ravitaillement';
import { direRegles, reglesDe, titreZone } from '../lib/reglementation';
import { formaterDistance } from '../lib/temps';
import type { CategorieLieu, Commerce, Delicat, Lieu, Pentes, PoiSurTrace, Position, Repere, PlanB, Sortie, Transport, Zone } from '../types';

interface Props {
  /** Plan de l'appli, le seul gardé hors ligne. */
  fond: Fond;
  choix: ChoixCalques;
  /** Photos et relief à la finesse de l'écran : quatre fois plus de données. */
  fin: boolean;
  /** Relief très fin gardé sur le téléphone pour cette rando. */
  reliefFin: boolean;
  /** Des images du relief ou des pentes manquent (ou plus) à l'écran. */
  surManque: (id: 'relief' | 'pentesIgn', oui: boolean) => void;
  /** Le fond choisi ne se charge pas : revenir au plan. */
  surFondEnPanne: () => void;
  morceaux: Position[][];
  /** Deux randos comparées : la seconde en bleu, en tirets pour laisser voir la première dessous. */
  deuxCouleurs?: boolean;
  pois: PoiSurTrace[];
  lieux: Lieu[];
  commerces?: Commerce[] | undefined;
  transports?: Transport[] | undefined;
  sorties: Sortie[];
  plansB?: PlanB[] | undefined;
  pentes: Pentes | undefined;
  delicats?: Delicat[] | undefined;
  zones: Zone[] | undefined;
  photos: PhotoAffichee[];
  reperes: Repere[];
  /** Itinéraires balisés gardés sur le téléphone. */
  balises?: BalisesGardees | null;
  /** Un appui sert à dessiner, mesurer ou poser un repère : les sentiers ne répondent pas. */
  muette?: boolean;
  /** Chemin réellement marché, coupé là où le suivi s'est interrompu. */
  marchee: Position[][];
  /** Hors du tracé : où le rejoindre. */
  rejoindre: Position | null;
  /** Par les sentiers, une fois calculé. */
  retour?: Position[] | null;
  /** Point touché sur le profil. */
  curseur: Position | null;
  /** Points de la mesure en cours, dans l'ordre où on les a touchés. */
  mesure: Position[];
  /** Toutes les randos à la fois ; null pour l'affichage habituel. */
  ensemble: Vue[] | null;
  surOuvrir: (id: string) => void;
  releve: Releve | null;
  /** GPS allumé ; sinon, la position affichée est la dernière connue, en gris. */
  enDirect?: boolean;
  suivre: boolean;
  /** Tourne avec le téléphone : ce que l'on a devant soi est en haut. */
  orientee?: boolean;
  surNord?: (avis?: string) => void;
  /** L'utilisateur a déplacé la carte : le recentrage automatique doit s'arrêter. */
  surDeplacement: () => void;
  surAppui?: ((p: Position) => void) | undefined;
  /** Tracé à la main en cours. */
  dessin?: Dessin | undefined;
  surPointDeplace?: ((i: number, p: Position) => void) | undefined;
  /** Amène la carte ici ; un nouvel objet la ramène, même au même endroit. */
  centre?: { position: Position } | null;
}

// Les bulles s'ouvrent à l'écart du bouton « Vue 3D », en haut, et des commandes, à droite.
L.Popup.mergeOptions({ maxWidth: 250, autoPanPaddingTopLeft: [10, 60], autoPanPaddingBottomRight: [60, 10] });

/** Le signe reste droit quand la carte tourne avec le téléphone (styles.css). */
const droit = (signe: string): string => `<span class="droit">${signe}</span>`;

/** Qui passe devant quand les repères se chevauchent. Les vôtres se montrent toujours ; un danger ou l'eau ne se cache pas derrière un point de vue. */
const RANGS = { mien: 0, danger: 1, eau: 2, zone: 3, service: 4, remarquable: 5, autre: 6 } as const;
/** Un peu plus que leur largeur : deux repères montrés ne se touchent pas. */
const ECART_REPERES_PX = 32;
/** De près, tout se montre : deux repères au même endroit ne se sépareraient jamais. */
const ZOOM_TOUS = 17;
const rangs = new WeakMap<L.Layer, number>();

function poser(ou: L.LatLngTuple, signe: string, nom: string, rang: number, classe = ''): L.Marker {
  const cote = classe === 'mien' ? 32 : 28;
  const m = L.marker(ou, { icon: L.divIcon({ className: `repere ${classe}`.trim(), html: droit(signe), iconSize: [cote, cote] }), title: nom, alt: nom, ...(classe === 'mien' ? { zIndexOffset: 500 } : {}) });
  rangs.set(m, rang);
  return m;
}

/** Cachés plutôt que retirés : ils ne se touchent plus et le clavier les saute, mais leur calque reste entier. */
function desserrer(m: L.Map) {
  const tous = m.getZoom() >= ZOOM_TOUS;
  const reperes: L.Marker[] = [];
  m.eachLayer((l) => { if (l instanceof L.Marker && rangs.has(l)) reperes.push(l); });
  const montres = eclaircir(reperes.map((r) => ({ ...m.project(r.getLatLng()), rang: rangs.get(r)! })), ECART_REPERES_PX);
  reperes.forEach((r, i) => { r.getElement()!.hidden = !tous && !montres[i]; });
}

/** leaflet.offline cherche l'image au niveau de la carte : pour des images fines, elle est rangée au niveau suivant. */
function reliefGarde(url: string, options: L.TileLayerOptions) {
  const couche = tileLayerOffline(url, options);
  couche._getStorageKey = ({ x, y, z }) => cleTuile(url, { x, y, z: z + (couche.options.zoomOffset ?? 0) });
  return couche;
}

const latlng = ([lon, lat]: Position): L.LatLngTuple => [lat, lon];

function bulle(p: { nom: string; detail: string; note?: string; lien?: string; titreLien?: string }): HTMLElement {
  const boite = document.createElement('div');
  const titre = document.createElement('strong');
  titre.textContent = p.nom;
  const detail = document.createElement('div');
  detail.textContent = p.detail;
  boite.append(titre, detail);
  if (p.note) boite.append(Object.assign(document.createElement('small'), { textContent: p.note }));
  if (p.lien) {
    const lien = Object.assign(document.createElement('a'), { href: p.lien, target: '_blank', rel: 'noopener' });
    lien.textContent = p.titreLien ?? 'Fiche refuges.info';
    boite.append(lien);
  }
  return boite;
}

const liberer = (e: L.TileEvent) => {
  const { src } = e.tile as HTMLImageElement;
  if (src.startsWith('blob:')) URL.revokeObjectURL(src);
};

export default function Carte({ fond, choix, fin, reliefFin, surFondEnPanne, surManque, morceaux, deuxCouleurs = false, pois, lieux, commerces, transports, sorties, plansB, pentes, delicats, zones, photos, reperes, balises = null, muette = false, marchee, rejoindre, retour = null, curseur, mesure, ensemble, surOuvrir, releve, enDirect = true, suivre, orientee = false, surNord, surDeplacement, surAppui, dessin, surPointDeplace, centre: cible }: Props) {
  const conteneur = useRef<HTMLDivElement>(null);
  const carte = useRef<L.Map | null>(null);
  const calques = useRef({ trace: L.layerGroup(), pois: L.layerGroup(), position: L.layerGroup(), photos: L.layerGroup(), reperes: L.layerGroup(), dessin: L.layerGroup(), marche: L.layerGroup(), rejoindre: L.layerGroup(), retour: L.layerGroup(), curseur: L.layerGroup(), mesure: L.layerGroup(), ensemble: L.layerGroup() });
  const categories = useRef<Record<CategorieLieu | 'commerces' | 'transports' | 'sorties' | 'pentes' | 'delicats' | 'zones', L.LayerGroup>>({
    vue: L.layerGroup(), nature: L.layerGroup(), patrimoine: L.layerGroup(), passage: L.layerGroup(), eau: L.layerGroup(), commerces: L.layerGroup(), transports: L.layerGroup(), sorties: L.layerGroup(), pentes: L.layerGroup(), delicats: L.layerGroup(), zones: L.layerGroup(),
  });
  const enLigne = useRef({
    // Lus d'abord sur le téléphone, comme la carte.
    relief: reliefGarde(CALQUE_RELIEF.url, { className: 'calque-relief', crossOrigin: true, opacity: 0.55, maxZoom: 19, ...grain(CALQUE_RELIEF.zoomMax, false), zIndex: 4, attribution: 'Relief © IGN' }),
    pentesIgn: tileLayerOffline(CALQUE_PENTES.url, { crossOrigin: true, opacity: 0.55, maxZoom: 19, maxNativeZoom: CALQUE_PENTES.zoomMax, zIndex: 5, attribution: 'Pentes © IGN' }),
    // Deux étages : les tracés gardés sur le téléphone et, avec du réseau, les images et leurs signes par-dessus.
    sentiers: L.layerGroup([L.tileLayer(SENTIERS.url, { pane: 'signes', maxZoom: 19, maxNativeZoom: SENTIERS.zoomMax, attribution: SENTIERS.attribution })]),
  });
  const gardes = useRef({ groupe: L.layerGroup().addTo(enLigne.current.sentiers), toile: null as L.Canvas | null });
  const actions = useRef({ surDeplacement, surAppui, surFondEnPanne, surManque, surPointDeplace, surOuvrir, enDessin: Boolean(dessin), dessin, muette });
  actions.current = { surDeplacement, surAppui, surFondEnPanne, surManque, surPointDeplace, surOuvrir, enDessin: Boolean(dessin), dessin, muette };

  useEffect(() => {
    const m = L.map(conteneur.current!, { zoomControl: false }).setView([45.6, 3.5], 6);
    m.createPane('balises').style.zIndex = '240'; // au-dessus du fond
    m.createPane('signes').style.zIndex = '250';
    m.createPane('pentes').style.zIndex = '390'; // sous le tracé, au-dessus du fond
    L.control.zoom({ position: 'topright', zoomInTitle: 'Agrandir la carte', zoomOutTitle: 'Réduire la carte' }).addTo(m);
    calques.current.trace.addTo(m);
    calques.current.position.addTo(m);
    for (const g of ['dessin', 'rejoindre', 'retour', 'curseur', 'mesure', 'ensemble'] as const) calques.current[g].addTo(m);
    // Pendant le tracé, un refuge, une gare ou une source touchés deviennent un point de passage.
    m.on('popupopen', ({ popup }: L.PopupEvent) => {
      const boite = popup.getContent();
      if (!(boite instanceof HTMLElement)) return;
      boite.querySelector('.passer')?.remove();
      if (!actions.current.enDessin) return;
      const bouton = Object.assign(document.createElement('button'), { type: 'button', className: 'btn passer', textContent: 'Passer par ici' });
      bouton.onclick = () => {
        const { lng, lat } = popup.getLatLng()!;
        m.closePopup();
        actions.current.surAppui?.([lng, lat]);
      };
      boite.append(bouton);
      popup.update();
    });
    m.on('zoomend', () => desserrer(m));
    m.on('dragstart', () => actions.current.surDeplacement());
    m.on('click', (e: L.LeafletMouseEvent) => actions.current.surAppui?.([e.latlng.lng, e.latlng.lat]));
    carte.current = m;
    const taille = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => m.invalidateSize());
    taille?.observe(conteneur.current!);
    return () => {
      taille?.disconnect();
      m.remove();
      carte.current = null;
    };
  }, []);

  const autre = choix.fond === 'plan' ? null : choix.fond;
  const photosFines = fin && autre === 'photos';
  useEffect(() => {
    if (!autre) return;
    const f = FONDS_EN_LIGNE[autre];
    const couche = L.tileLayer(f.url, { attribution: f.attribution, maxZoom: 19, ...grain(f.zoomMax, photosFines), ...(f.zoomMin ? { minNativeZoom: f.zoomMin } : {}) });
    // Réseau perdu : une carte grise serait dangereuse, on revient au plan gardé sur le téléphone.
    let chargees = 0;
    let echecs = 0;
    couche.on('tileload', () => chargees++);
    couche.on('tileerror', () => {
      if (++echecs >= 4 && (chargees === 0 || !navigator.onLine)) actions.current.surFondEnPanne();
    });
    const coupure = () => actions.current.surFondEnPanne();
    window.addEventListener('offline', coupure);
    if (navigator.onLine) couche.addTo(carte.current!);
    else coupure();
    return () => {
      window.removeEventListener('offline', coupure);
      couche.remove();
    };
  }, [autre, photosFines]);

  useEffect(() => {
    if (autre) return;
    const couche = tileLayerOffline(fond.url, {
      attribution: fond.attribution,
      maxZoom: 19,
      maxNativeZoom: fond.zoomMax,
      ...(fond.zoomMin ? { minNativeZoom: fond.zoomMin, minZoom: fond.zoomMin - 2 } : {}),
      crossOrigin: true,
    });
    // leaflet.offline crée une adresse « blob: » par tuile lue en mémoire : la libérer évite la fuite.
    couche.on('tileunload', liberer);
    // Hors de France, le Plan IGN n'a pas d'image : celle de l'IGN espagnol la remplace.
    couche.on('tileerror', (e: L.TileErrorEvent) => {
      const image = e.tile as HTMLImageElement;
      const adresse = image.dataset.plan ?? image.src;
      if (image.dataset.dessin) return;
      const relais = image.dataset.plan ? null : relaisEspagnol(adresse);
      image.dataset.plan = adresse;
      if (relais) {
        image.src = relais;
        return;
      }
      // En Suisse, la carte nationale. Plus loin encore : l'appli la dessine, d'après OpenStreetMap.
      image.dataset.dessin = 'oui';
      void imageSuisse(adresse).then((b) => b ?? dessinerPour(adresse)).then((b) => {
        // Image sortie de l'écran entre-temps : son adresse ne serait jamais libérée.
        if (b && image.isConnected) image.src = URL.createObjectURL(b);
      }).catch(noterDans('carte dessinée'));
    });
    couche.addTo(carte.current!);
    return () => {
      couche.remove();
    };
  }, [fond, autre]);

  // Un calque de pentes vide se lirait « pas de pente raide » : ses images manquantes sont signalées.
  useEffect(() => {
    for (const id of ['relief', 'pentesIgn'] as const) {
      const couche = enLigne.current[id];
      let rates = 0;
      couche.on('loading', () => { rates = 0; });
      couche.on('tileerror', (e: L.TileErrorEvent) => {
        const image = e.tile as HTMLImageElement;
        const manque = () => {
          rates++;
          if (carte.current?.hasLayer(couche)) actions.current.surManque(id, true);
        };
        if (id !== 'relief' || image.dataset.agrandi) return manque();
        image.dataset.agrandi = 'oui';
        void agrandirParent(image.src).then((b) => {
          if (!b) manque();
          else if (image.isConnected) image.src = URL.createObjectURL(b);
        }, manque);
      });
      couche.on('load', () => actions.current.surManque(id, rates > 0));
      couche.on('remove', () => actions.current.surManque(id, false));
      couche.on('tileunload', liberer);
    }
  }, []);

  // Relief : au plus fin avec du réseau ; sinon, ce qui est gardé sur le téléphone.
  useEffect(() => {
    const couche = enLigne.current.relief;
    const affichee = carte.current!.hasLayer(couche);
    couche.remove(); // Leaflet ne relit la taille des images qu'en remettant la couche
    Object.assign(couche.options, grain(fin ? CALQUE_RELIEF.zoomEnLigne : reliefFin ? CALQUE_RELIEF.zoomFin : CALQUE_RELIEF.zoomMax, fin));
    if (affichee) couche.addTo(carte.current!);
  }, [fin, reliefFin]);

  // Ajoute ou retire chaque calque selon les cases cochées.
  useEffect(() => {
    const groupes: Record<CalqueId, L.Layer> = { ...categories.current, ...enLigne.current, marche: calques.current.marche, refuges: calques.current.pois, photos: calques.current.photos, reperes: calques.current.reperes };
    for (const id of Object.keys(groupes) as CalqueId[]) {
      if (choix.actifs[id]) groupes[id].addTo(carte.current!);
      else groupes[id].remove();
    }
  }, [choix.actifs]);

  useEffect(() => {
    const groupe = calques.current.trace.clearLayers();
    morceaux.forEach((m, i) => {
      const second = deuxCouleurs && i === 1;
      if (!second) L.polyline(m.map(latlng), { color: '#fff', weight: 8, opacity: 0.9, interactive: false }).addTo(groupe);
      L.polyline(m.map(latlng), second ? { color: '#1668d9', weight: 4, dashArray: '10 10', interactive: false } : { color: '#b4235a', weight: 4, interactive: false }).addTo(groupe);
    });
    const tous = morceaux.flat();
    if (tous.length) carte.current!.fitBounds(L.latLngBounds(tous.map(latlng)), { padding: [30, 30] });
  }, [morceaux, deuxCouleurs]);

  useEffect(() => {
    const { groupe } = gardes.current;
    groupe.clearLayers();
    if (!balises) return;
    // Une seule toile pour des milliers de tronçons ; un doigt peut tomber à côté du trait.
    gardes.current.toile ??= L.canvas({ pane: 'balises', tolerance: 10 });
    for (const g of balises.groupes) {
      L.polyline(lignesDe(g).map((l) => l.map(latlng)), { renderer: gardes.current.toile, color: balises.itineraires[g.suivis[0]!]!.couleur, weight: 4, opacity: 0.8 })
        // L'appui continue jusqu'à la carte : en rando, il situe aussi.
        .on('click', (e: L.LeafletMouseEvent) => {
          if (actions.current.muette) return;
          // Sous les deux rangées de boutons, si la carte est assez haute.
          const haut = carte.current!.getSize().y > 300 ? 120 : 60;
          L.popup({ autoPanPaddingTopLeft: [10, haut] }).setLatLng(e.latlng).setContent(bulle(direItineraires(balises.itineraires, g.suivis))).openOn(carte.current!);
        })
        .addTo(groupe);
    }
  }, [balises]);

  useEffect(() => {
    const groupe = calques.current.marche.clearLayers();
    // En pointillés ronds, comme des pas : le tracé prévu reste visible entre eux ; le blanc passe sous lui.
    for (const m of marchee) {
      L.polyline(m.map(latlng), { pane: 'pentes', color: '#fff', weight: 9, opacity: 0.8, interactive: false }).addTo(groupe);
      L.polyline(m.map(latlng), { color: '#14213d', weight: 5, dashArray: '0.1 9', lineCap: 'round', interactive: false }).addTo(groupe);
    }
  }, [marchee]);

  useEffect(() => {
    const groupe = calques.current.rejoindre.clearLayers();
    if (rejoindre && releve) L.polyline([latlng(releve.position), latlng(rejoindre)], { color: '#a32015', weight: 4, dashArray: '8 8', interactive: false }).addTo(groupe);
  }, [rejoindre, releve]);

  useEffect(() => {
    const groupe = calques.current.retour.clearLayers();
    if (!retour) return;
    const points = retour.map(latlng);
    L.polyline(points, { color: '#fff', weight: 9, opacity: 0.9, interactive: false }).addTo(groupe);
    // Jusqu'au sentier, à vol d'oiseau : aucun chemin connu.
    L.polyline(points.slice(0, 2), { color: '#a32015', weight: 3, dashArray: '4 8', interactive: false }).addTo(groupe);
    if (points.length > 2) L.polyline(points.slice(1), { color: '#a32015', weight: 5, interactive: false }).addTo(groupe);
    // Un zoom en cours (250 ms) ramènerait ensuite la carte ailleurs : on le laisse finir.
    const attente = setTimeout(() => carte.current?.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 17, animate: false }), 300);
    return () => clearTimeout(attente);
  }, [retour]);

  useEffect(() => {
    const groupe = calques.current.curseur.clearLayers();
    if (!curseur) return;
    L.circleMarker(latlng(curseur), { radius: 9, color: '#fff', weight: 3, fillColor: '#14213d', fillOpacity: 1, interactive: false }).addTo(groupe);
    carte.current!.panInside(latlng(curseur), { padding: [50, 50], animate: false });
  }, [curseur]);

  useEffect(() => {
    const groupe = calques.current.mesure.clearLayers();
    if (mesure.length > 1) L.polyline(mesure.map(latlng), { color: '#6b21a8', weight: 3, interactive: false }).addTo(groupe);
    for (const p of mesure) L.circleMarker(latlng(p), { radius: 6, color: '#fff', weight: 2, fillColor: '#6b21a8', fillOpacity: 1, interactive: false }).addTo(groupe);
  }, [mesure]);

  useEffect(() => {
    const groupe = calques.current.ensemble.clearLayers();
    if (!ensemble) return;
    for (const v of ensemble) {
      const boite = bulle({ nom: v.nom, detail: v.detail ?? (v.marchee ? 'Marchée' : 'Préparée') });
      const bouton = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: 'Ouvrir' });
      bouton.onclick = () => actions.current.surOuvrir(v.id);
      boite.append(bouton);
      for (const l of v.lignes) {
        L.polyline(l.map(latlng), { color: v.couleur ?? (v.marchee ? '#1f5c45' : '#55655d'), weight: v.marchee || v.couleur ? 5 : 3, ...(v.marchee || v.couleur ? {} : { dashArray: '6 6' }), interactive: false }).addTo(groupe);
        // Une ligne fine se touche mal avec un doigt : une plus large, invisible, prend l'appui.
        L.polyline(l.map(latlng), { weight: 26, opacity: 0 }).bindPopup(boite).addTo(groupe);
      }
    }
    const tous = ensemble.flatMap((v) => v.lignes.flat());
    if (tous.length) carte.current!.fitBounds(L.latLngBounds(tous.map(latlng)), { padding: [30, 30] });
  }, [ensemble]);

  useEffect(() => {
    const groupes = categories.current;
    Object.values(groupes).forEach((g) => g.clearLayers());
    for (const l of lieux.filter((x) => !estRetour(x))) {
      poser(latlng(l.position), CATEGORIES[l.categorie].signe, l.nom, l.categorie === 'eau' ? RANGS.eau : l.remarquable ? RANGS.remarquable : RANGS.autre)
        .bindPopup(bulle({ nom: `${l.remarquable ? '⭐ ' : ''}${l.nom}`, detail: `${l.nature} · à ${Math.round(l.ecart)} m du tracé`, note: provenance(l) }))
        .addTo(groupes[l.categorie]);
    }
    for (const c of new Map(commerces?.map((x) => [x.id, x])).values()) {
      poser(latlng(c.position), SIGNES[c.type], c.nom, RANGS.service)
        .bindPopup(bulle({ nom: c.nom, detail: `${c.nature} · à ${Math.round(c.ecart / 10) * 10} m du parcours`, note: `${c.horaires ? direHoraires(c.horaires) : 'Horaires inconnus'}${c.tel ? ` · ${c.tel}` : ''} · OpenStreetMap` }))
        .addTo(groupes.commerces);
    }
    for (const t of transports ?? []) {
      poser(latlng(t.position), SIGNES_TRANSPORT[t.type], t.nom, RANGS.service)
        .bindPopup(bulle({ nom: t.nom, detail: `${{ train: 'gare', car: 'car', bateau: 'embarcadère' }[t.type]} · à ${formaterDistance(t.ecart)} du parcours`, note: `Horaires à vérifier · ${t.id.startsWith('osm-') ? 'OpenStreetMap' : 'IGN'}` }))
        .addTo(groupes.transports);
    }
    for (const p of plansB ?? []) L.polyline(p.ligne.map(latlng), { color: '#0f766e', weight: 5, dashArray: '2 9' }).bindPopup('Plan B : par le bas').addTo(groupes.sorties);
    for (const s of sorties) {
      const texte = bulle({ nom: `Échappatoire vers ${nomRoute(s)}`, detail: s.metres ? `${formaterDistance(s.metres)} · + ${s.plus} m · − ${s.moins} m` : 'Le parcours touche la route ici.', note: 'Calculée sur les sentiers IGN : vérifiez sur la carte.' });
      if (s.trace.length > 1) L.polyline(s.trace.map(latlng), { color: '#6b21a8', weight: 4, dashArray: '6 8' }).bindPopup(texte).addTo(groupes.sorties);
      L.circleMarker(latlng(s.trace.at(-1)!), { radius: 6, color: '#fff', weight: 2, fillColor: '#6b21a8', fillOpacity: 1 }).bindPopup(texte).addTo(groupes.sorties);
    }
    for (const p of pentes?.passages ?? []) {
      L.polyline(extraire(morceaux[0]!, p.de, p.a).map(latlng), { pane: 'pentes', color: p.type === 'sur' ? '#d00000' : '#ff9500', weight: 18, opacity: 0.6, lineCap: 'butt' })
        .bindPopup(bulle({ nom: '⛰️ Pente raide', detail: decrirePente(p), note: 'Calculée à 35 m près. Pas un avis sur le risque d’avalanche.' }))
        .addTo(groupes.pentes);
    }
    for (const p of delicats ?? []) {
      const nom = nomDelicat(p);
      const texte = () => bulle({ nom, detail: `${p.niveau ? `${NIVEAUX[p.niveau]!.detail}. ` : ''}Km ${(p.de / 1000).toFixed(1).replace('.', ',')}${p.a - p.de > 50 ? `, sur ${formaterDistance(p.a - p.de)}` : ''}.`, note: 'D’après OpenStreetMap : l’état du jour n’est pas connu.' });
      if (p.a - p.de > 20) L.polyline(extraire(morceaux[0]!, p.de, p.a).map(latlng), { pane: 'pentes', color: '#ffd500', weight: 14, opacity: 0.85, lineCap: 'butt' }).bindPopup(texte()).addTo(groupes.delicats);
      poser(latlng(p.position), TYPES_DELICAT[p.type].signe, nom, RANGS.danger, 'delicat').bindPopup(texte()).addTo(groupes.delicats);
    }
    for (const z of zones ?? []) {
      for (const p of z.passages) {
        poser(latlng(p.entree), '🛡️', titreZone(z), RANGS.zone)
          .bindPopup(bulle({ nom: titreZone(z), detail: direRegles(z).join(' '), note: `Du km ${(p.de / 1000).toFixed(1).replace('.', ',')} au km ${(p.a / 1000).toFixed(1).replace('.', ',')}. `, lien: reglesDe(z).lien, titreLien: 'Page officielle' }))
          .addTo(groupes.zones);
      }
    }
  }, [lieux, commerces, transports, sorties, plansB, pentes, delicats, zones, morceaux]);

  useEffect(() => {
    const groupe = calques.current.photos.clearLayers();
    for (const p of photos) {
      if (!p.position) continue;
      const boite = bulle({ nom: p.legende || 'Photo', detail: new Date(p.date).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }) });
      boite.prepend(Object.assign(document.createElement('img'), { src: p.adresse, alt: p.legende || 'Photo de la rando', className: 'apercu' }));
      poser(latlng(p.position), '📷', p.legende || 'Photo', RANGS.autre)
        .bindPopup(boite, { minWidth: 200 })
        .addTo(groupe);
    }
  }, [photos]);

  useEffect(() => {
    const groupe = calques.current.reperes.clearLayers();
    for (const r of reperes) {
      const { signe, nom } = TYPES_REPERE[r.type];
      poser(latlng(r.position), signe, nomRepere(r), RANGS.mien, 'mien')
        .bindPopup(bulle({ nom: nomRepere(r), detail: `${r.note ? `${nom} · ` : ''}km ${(r.d / 1000).toFixed(1).replace('.', ',')}${r.ecart > 50 ? ` · à ${formaterDistance(r.ecart)} du parcours` : ''}`, note: `Votre repère du ${new Date(r.le).toLocaleDateString('fr-FR', { dateStyle: 'medium' })}` }))
        .addTo(groupe);
    }
  }, [reperes]);

  // Après tout ce qui pose, montre ou cache des repères ; le zoom s'en charge ensuite.
  useEffect(() => desserrer(carte.current!), [lieux, commerces, transports, sorties, plansB, pentes, delicats, zones, morceaux, photos, reperes, choix.actifs]);

  useEffect(() => {
    const groupe = calques.current.pois.clearLayers();
    // Un seul repère par lieu, même si l'on y passe deux fois.
    for (const p of pois.filter((x) => !estRetour(x)).map((x) => ({ ...x, nom: nomLieu(x.nom) }))) {
      L.circleMarker(latlng(p.position), {
        radius: p.type === 'eau' ? 6 : 8,
        color: '#fff',
        weight: 2,
        fillColor: tari(p) ? '#8a8a8a' : p.type === 'eau' ? '#1668d9' : estCamping(p) ? '#9a5b00' : '#1f5c45',
        fillOpacity: 1,
      })
        .bindPopup(bulle(p))
        .addTo(groupe);
    }
  }, [pois]);

  useEffect(() => {
    const groupe = calques.current.dessin.clearLayers();
    const trace = actions.current.dessin;
    if (!trace) return;
    for (const t of trace.troncons) {
      L.polyline(t.ligne.map(latlng), { color: '#fff', weight: 8, opacity: 0.9, interactive: false }).addTo(groupe);
      L.polyline(t.ligne.map(latlng), { color: '#1668d9', weight: 4, interactive: false, ...(t.droit ? { dashArray: '4 8' } : {}) }).addTo(groupe);
    }
    trace.points.forEach((p, i) => {
      const bout = i === 0 ? ' debut' : i === trace.points.length - 1 ? ' fin' : '';
      const titre = i === 0 ? 'Départ du tracé' : `Point ${i + 1} du tracé`;
      const m = L.marker(latlng(p), { draggable: true, icon: L.divIcon({ className: `point${bout}`, html: '<i></i>', iconSize: [36, 36] }), title: titre, alt: titre, zIndexOffset: 1000 });
      m.on('dragend', () => actions.current.surPointDeplace?.(i, [m.getLatLng().lng, m.getLatLng().lat]));
      m.addTo(groupe);
    });
    // Pas à chaque relief reçu : redessiner ferait lâcher le point que l'on déplace.
  }, [dessin?.points]);

  useEffect(() => {
    if (cible) carte.current!.setView(latlng(cible.position), 14);
  }, [cible]);

  const centre = useRef(false);
  useEffect(() => {
    const groupe = calques.current.position.clearLayers();
    if (!releve) {
      centre.current = false;
      return;
    }
    const ici = latlng(releve.position);
    L.circle(ici, { radius: releve.precision, weight: 1, color: '#1668d9', fillOpacity: 0.1 }).addTo(groupe);
    L.circleMarker(ici, { radius: 9, color: '#fff', weight: 3, fillColor: enDirect ? '#e8590c' : '#6b6b6b', fillOpacity: 1 }).addTo(groupe);
    // À chaque fois que l'on se situe, on s'approche de nouveau.
    if (!enDirect) centre.current = false;
    if (!suivre || !enDirect) return;
    // On s'approche une fois, au premier relevé ; ensuite le zoom choisi à la main est respecté.
    const zoom = carte.current!.getZoom();
    carte.current!.setView(ici, centre.current ? zoom : Math.max(zoom, 16));
    centre.current = true;
  }, [releve, suivre, enDirect]);

  // Le cadre entier tourne, agrandi pour que ses coins ne se voient pas. Leaflet n'en sait rien : les gestes sont donc arrêtés.
  const nord = useRef<HTMLSpanElement>(null);
  const sortir = useRef(surNord);
  sortir.current = surNord;
  useEffect(() => {
    if (!orientee) return;
    const cadre = conteneur.current!;
    let tourne = 0;
    const arreter = suivreBoussole((cap) => {
      // Sans repasser par zéro : la carte ferait un tour complet à chaque passage au nord.
      tourne += ((tour(-cap - tourne) + 180) % 360) - 180;
      cadre.style.setProperty('--tourne', `${tourne}deg`);
      nord.current?.style.setProperty('--tourne', `${tourne}deg`);
    }, () => sortir.current?.('La boussole ne répond pas sur ce téléphone.'));
    carte.current?.closePopup();
    return () => {
      arreter();
      cadre.style.removeProperty('--tourne');
    };
  }, [orientee]);

  return (
    <>
      <div ref={conteneur} className={orientee ? 'carte orientee' : 'carte'} role="region" aria-label="Carte du parcours" />
      {orientee && (
        <div className="voile" onPointerDown={(e) => e.target === e.currentTarget && surNord?.()}>
          <button type="button" className="btn nord" aria-label="Remettre le nord en haut" onClick={() => surNord?.()}><span ref={nord}>▲<small>N</small></span></button>
          <div className="zooms">
            <button type="button" className="btn" aria-label="Agrandir la carte" onClick={() => carte.current?.zoomIn()}>+</button>
            <button type="button" className="btn" aria-label="Réduire la carte" onClick={() => carte.current?.zoomOut()}>−</button>
          </div>
          <small className="credit">{(autre ? FONDS_EN_LIGNE[autre] : fond).attribution.replace(/<[^>]+>/g, '')}</small>
        </div>
      )}
    </>
  );
}
