// Préparer (avec réseau) : chercher, voir la fiche, créer une rando. « En rando » est dans marche.js.
import { cumul, projeter, echantillonner, denivele, duree, gpx, extrait, distance } from './geo.js';
import * as src from './sources.js';

const RACINE = new URL('..', import.meta.url);
const $ = s => document.querySelector(s);

/** Élément HTML sans jamais interpréter les textes venus de l'extérieur. */
export function el(tag, attrs = {}, ...enfants) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...enfants.flat().filter(x => x != null && x !== false));
  return e;
}

const km = m => `${(m / 1000).toFixed(m < 10000 ? 1 : 0).replace('.', ',')} km`;
const heures = h => `${Math.floor(h)} h ${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
export const dire = t => { $('#etat').textContent = t; };
export const lire = (cle, defaut) => { try { return JSON.parse(localStorage.getItem(cle)) ?? defaut; } catch { return defaut; } };
export const ecrire = (cle, v) => { try { localStorage.setItem(cle, JSON.stringify(v)); } catch { dire('Mémoire pleine : non enregistré.'); } };

export const carte = L.map('carte', { zoomControl: false, attributionControl: true }).setView([45.6, 3.5], 6);
L.control.zoom({ position: 'topright' }).addTo(carte);
L.tileLayer(src.URL_TUILE, { maxZoom: 19, maxNativeZoom: 18, crossOrigin: true, attribution: '© IGN' }).addTo(carte);
const balisage = L.tileLayer('https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png',
  { maxZoom: 19, maxNativeZoom: 18, opacity: .75, attribution: '© OpenStreetMap, Waymarked Trails' });
balisage.addTo(carte);
/** Le calque des sentiers balisés n'est pas gardé hors ligne : on le retire en rando. */
export const voirBalisage = oui => oui ? balisage.addTo(carte) : balisage.remove();
const calqueTrace = L.layerGroup().addTo(carte);
const calqueRefuges = L.layerGroup().addTo(carte);
const latlng = p => [p[1], p[0]];

export const courant = { rando: null, ligne: null, d: null, refuges: [], profil: [] };

export function dessiner(morceaux) {
  calqueTrace.clearLayers();
  for (const m of morceaux) {
    L.polyline(m.map(latlng), { color: '#fff', weight: 8, opacity: .9 }).addTo(calqueTrace);
    L.polyline(m.map(latlng), { color: '#b4235a', weight: 4 }).addTo(calqueTrace);
  }
  carte.fitBounds(L.latLngBounds(morceaux.flat().map(latlng)), { padding: [30, 30] });
}

export function dessinerRefuges(liste) {
  calqueRefuges.clearLayers();
  for (const r of liste) {
    L.circleMarker(latlng(r.pos), { radius: 8, color: '#fff', weight: 2, fillColor: '#1f5c45', fillOpacity: 1 })
      .bindPopup(el('div', {}, el('strong', {}, r.nom), el('br'),
        [r.type, r.alt && `${r.alt} m`, r.places && `${r.places} places`, r.etat].filter(Boolean).join(' · '),
        r.lien && el('div', {}, el('a', { href: r.lien, target: '_blank', rel: 'noopener' }, 'Fiche refuges.info'))))
      .addTo(calqueRefuges);
  }
}

export function onglet(nom) {
  for (const b of document.querySelectorAll('[data-onglet]')) b.setAttribute('aria-selected', b.dataset.onglet === nom);
  for (const p of document.querySelectorAll('[data-volet]')) p.hidden = p.dataset.volet !== nom;
}
for (const b of document.querySelectorAll('[data-onglet]')) b.addEventListener('click', () => onglet(b.dataset.onglet));

function carteRando(r) {
  return el('li', {}, el('button', { type: 'button', class: 'rando', onclick: () => ouvrir(r.id) },
    el('span', { class: 'ref' }, r.ref || '·'),
    el('span', {}, el('strong', {}, r.nom), el('small', {}, src.NIVEAUX[r.niveau] || 'Balisé'))));
}

let resultats = [];
function afficherListe() {
  const niveau = $('#niveau').value;
  const vus = resultats.filter(r => !niveau || r.niveau === niveau);
  $('#liste').replaceChildren(...vus.map(carteRando));
}
async function lister(demande) {
  dire('Recherche…');
  try {
    resultats = await demande();
    afficherListe();
    dire(resultats.length ? `${resultats.length} itinéraires${resultats.length >= 40 ? ' (les premiers : zoomez pour affiner)' : ''}` : 'Aucun itinéraire ici.');
  } catch {
    dire(navigator.onLine ? 'La recherche n’a pas répondu. Réessayez.' : 'Pas de réseau : la recherche attendra.');
  }
}
$('#ici').addEventListener('click', () => {
  if (carte.getZoom() < 9) return dire('Zoomez sur un massif ou une vallée, puis réessayez.');
  const b = carte.getBounds();
  lister(() => src.randosDansZone([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]));
});
$('#recherche').addEventListener('submit', e => {
  e.preventDefault();
  const t = $('#mots').value.trim();
  if (t) lister(() => src.chercher(t));
});
$('#niveau').addEventListener('change', afficherListe);

const favoris = () => lire('rando.favoris', []);
export function afficherFavoris() {
  const f = favoris();
  $('#favoris').replaceChildren(...(f.length ? f.map(carteRando) : [el('li', { class: 'vide' }, 'Aucun favori pour le moment.')]));
}

function telecharger(nom, texte) {
  const a = el('a', { href: URL.createObjectURL(new Blob([texte], { type: 'application/gpx+xml' })), download: nom });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/** La plus longue portion continue sert aux mesures : on ne compte pas les trous du tracé. */
const principale = morceaux => morceaux.map(m => [cumul(m).at(-1), m]).sort((a, b) => b[0] - a[0])[0][1];

export async function ouvrir(id) {
  dire('Chargement du tracé…');
  let rando;
  try { rando = await src.itineraire(id); }
  catch { return dire('Tracé indisponible. Réessayez avec du réseau.'); }
  montrer(rando);
}

export function montrer(rando) {
  courant.rando = rando;
  courant.ligne = principale(rando.morceaux);
  courant.d = cumul(courant.ligne);
  courant.refuges = [];
  courant.profil = [];
  dessiner(rando.morceaux);
  calqueRefuges.clearLayers();
  dire('');
  fiche();
  onglet('fiche');
  document.dispatchEvent(new CustomEvent('rando', { detail: rando }));
}

function fiche() {
  const { rando, ligne, d } = courant;
  const total = d.at(-1);
  const boucle = distance(ligne[0], ligne.at(-1)) < 200;
  const fav = favoris().some(f => f.id === rando.id);
  const infos = el('p', { id: 'mesures' });
  const listeRefuges = el('ul', { class: 'liste', id: 'refuges-fiche' });
  const bFav = el('button', { type: 'button', class: 'btn', 'aria-pressed': fav, onclick: () => {
    const autres = favoris().filter(f => f.id !== rando.id);
    const actif = bFav.getAttribute('aria-pressed') !== 'true';
    if (actif) autres.push({ id: rando.id, nom: rando.nom, ref: rando.ref });
    ecrire('rando.favoris', autres);
    bFav.setAttribute('aria-pressed', actif);
    afficherFavoris();
  } }, '★ Favori');

  $('#fiche').replaceChildren(
    el('h2', {}, rando.nom),
    el('p', {}, `${km(total)} ${boucle ? '· boucle' : ''}`),
    rando.morceaux.length > 1 ? el('p', { class: 'alerte' },
      `Tracé discontinu dans OpenStreetMap (${rando.morceaux.length} morceaux). Les mesures portent sur le plus long : vérifiez sur place.`) : '',
    infos,
    el('div', { class: 'actions' },
      bFav,
      el('button', { type: 'button', class: 'btn', onclick: () => telecharger(`rando-${rando.id}.gpx`, gpx(rando.nom, rando.morceaux)) }, 'GPX'),
      el('button', { type: 'button', class: 'btn', onclick: async e => {
        e.target.disabled = true;
        dire('Relief et refuges…');
        const cible = courant.rando;
        const pas = Math.max(100, total / 1500);
        const [p, r] = await Promise.allSettled([src.profil(echantillonner(ligne, pas)), src.refugesProches(ligne, projeter, d)]);
        if (cible !== courant.rando) return;
        if (p.status === 'fulfilled') {
          courant.profil = p.value;
          const { plus, moins } = denivele(p.value.map(x => x.alt));
          infos.textContent = `Dénivelé : + ${plus} m, − ${moins} m · environ ${heures(duree(total, plus, moins))} de marche`;
        } else infos.textContent = 'Relief indisponible.';
        if (r.status === 'fulfilled') {
          courant.refuges = r.value;
          dessinerRefuges(r.value);
          listeRefuges.replaceChildren(...(r.value.length ? r.value.map(x => el('li', {}, el('strong', {}, x.nom),
            el('small', {}, `km ${(x.km / 1000).toFixed(1)} · ${x.type} · à ${Math.round(x.ecart)} m`)))
            : [el('li', { class: 'vide' }, 'Aucun refuge à moins de 800 m du tracé.')]));
        } else listeRefuges.replaceChildren(el('li', { class: 'vide' }, 'refuges.info n’a pas répondu.'));
        e.target.disabled = false;
        dire('');
        document.dispatchEvent(new CustomEvent('details'));
      } }, 'Relief et refuges')),
    listeRefuges);
}

afficherFavoris();
if ('serviceWorker' in navigator) navigator.serviceWorker.register(new URL('sw.js', RACINE), { scope: RACINE.pathname });
// Sans « await » : ces modules importent celui-ci, les attendre ici bloquerait tout.
Promise.all([import('./sejour.js'), import('./marche.js')]).then(([s, m]) => {
  m.demarrer();
  s.demarrer({ montrer, ouvrir, el, km, heures, latlng, extrait, partir: m.partir });
  const rel = Number(new URLSearchParams(location.search).get('rel'));
  if (rel) ouvrir(rel);
});
