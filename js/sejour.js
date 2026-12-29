// La rando préparée : portion à parcourir, nuits en refuge, étapes et cartes hors ligne.
import { cumul, projeter, echantillonner, tuilesCouloir, margePour, etapes, gpx, assembler } from './geo.js';
import * as src from './sources.js';
import { carte, courant, dire, lire, ecrire, dessiner, dessinerRefuges, onglet } from './app.js';

const ZOOMS = [9, 10, 11, 12, 13, 14, 15, 16, 17];
const MAXI = 12000;       // tuiles par rando, pour rester raisonnable avec le service IGN
const DONNEES = 'rando-sejours';
const cleSejour = id => `./sejours/${id}.json`;
const nomTuiles = id => `rando-tuiles-${id}`;
const $ = s => document.querySelector(s);
let outils, sejour = null, arret = false;

async function enregistrer(s) {
  await (await caches.open(DONNEES)).put(cleSejour(s.id), new Response(JSON.stringify(s)));
  ecrire('rando.sejours', [...lire('rando.sejours', []).filter(x => x.id !== s.id), { id: s.id, nom: s.nom }]);
  listerSejours();
}

async function ouvrirSejour(id) {
  const r = await (await caches.open(DONNEES)).match(cleSejour(id));
  if (!r) return dire('Cette rando n’est plus sur le téléphone.');
  sejour = await r.json();
  courant.rando = null;
  courant.ligne = sejour.ligne;
  courant.d = cumul(sejour.ligne);
  $('#fiche').replaceChildren(outils.el('p', { class: 'vide' }, 'Choisissez une randonnée.'));
  dessiner([sejour.ligne]);
  dessinerRefuges(sejour.refuges);
  ecrire('rando.active', sejour.id);
  afficherSejour();
  onglet('sejour');
}

async function supprimer(id) {
  if (!confirm('Retirer cette rando et ses cartes du téléphone ?')) return;
  await caches.delete(nomTuiles(id));
  await (await caches.open(DONNEES)).delete(cleSejour(id));
  ecrire('rando.sejours', lire('rando.sejours', []).filter(x => x.id !== id));
  if (sejour?.id === id) { sejour = null; $('#sejour').replaceChildren(); }
  listerSejours();
}

function listerSejours() {
  const { el } = outils;
  const l = lire('rando.sejours', []);
  $('#sejours').replaceChildren(...(l.length ? l.map(s => el('li', { class: 'ligne' },
    el('button', { type: 'button', class: 'rando', onclick: () => ouvrirSejour(s.id) }, el('strong', {}, s.nom)),
    el('button', { type: 'button', class: 'btn', 'aria-label': `Retirer ${s.nom}`, onclick: () => supprimer(s.id) }, 'Retirer')))
    : [el('li', { class: 'vide' }, 'Aucune rando préparée. Cherchez une randonnée puis choisissez la portion à parcourir.')]));
}

/** Formulaire sous la fiche : de quel kilomètre à quel kilomètre. */
function proposerPortion() {
  const { el, km, extrait } = outils;
  const total = courant.d.at(-1) / 1000;
  const de = el('input', { type: 'number', min: 0, max: total.toFixed(1), step: 0.1, value: 0, inputmode: 'decimal' });
  const a = el('input', { type: 'number', min: 0, max: total.toFixed(1), step: 0.1, value: Math.min(total, 60).toFixed(1), inputmode: 'decimal' });
  const sens = el('input', { type: 'checkbox' });
  const apercu = () => {
    const x = Math.max(0, +de.value * 1000), y = Math.min(courant.d.at(-1), +a.value * 1000);
    if (y - x < 200) return null;
    const ligne = extrait(courant.ligne, x, y);
    if (sens.checked) ligne.reverse();
    return ligne;
  };
  const voir = () => { const l = apercu(); if (l) dessiner([l]); };
  de.addEventListener('change', voir);
  a.addEventListener('change', voir);
  $('#fiche').append(el('form', { class: 'portion', onsubmit: async e => {
    e.preventDefault();
    const ligne = apercu();
    if (!ligne) return dire('Choisissez une portion d’au moins 200 m.');
    const bouton = e.submitter;
    bouton.disabled = true;
    try { await preparer(ligne, `${courant.rando.nom} (${km(cumul(ligne).at(-1))})`); }
    finally { bouton.disabled = false; }
  } },
    el('h3', {}, 'Ma portion'),
    el('label', {}, 'Du km', de), el('label', {}, 'au km', a),
    el('label', { class: 'coche' }, sens, 'Marcher dans l’autre sens'),
    el('button', { class: 'btn main' }, 'Créer ma rando')));
}

async function preparer(ligne, nom) {
  const d = cumul(ligne);
  if (d.at(-1) > 400000) return dire('Plus de 400 km : découpez en plusieurs randos.');
  dire('Relief et refuges…');
  const [p, r] = await Promise.allSettled([
    src.profil(echantillonner(ligne, Math.max(50, d.at(-1) / 3000))),
    src.refugesProches(ligne, projeter, d),
  ]);
  sejour = {
    id: Date.now().toString(36), nom, ligne, nuits: [],
    profil: p.status === 'fulfilled' ? p.value : [],
    refuges: r.status === 'fulfilled' ? r.value : [],
    manques: [p.status !== 'fulfilled' && 'relief', r.status !== 'fulfilled' && 'refuges'].filter(Boolean),
  };
  await enregistrer(sejour);
  history.replaceState(null, '', location.pathname); // au retour, on rouvre la rando, pas la recherche
  await ouvrirSejour(sejour.id);
  dire('Rando créée. Choisissez vos nuits puis téléchargez les cartes.');
}

function afficherSejour() {
  const { el, km, heures } = outils;
  const s = sejour, total = cumul(s.ligne).at(-1);
  const liste = etapes(total, s.refuges.filter(r => s.nuits.includes(r.id)), s.profil);
  const tuiles = tuilesCouloir(s.ligne, ZOOMS, margePour);
  const progres = el('p', { id: 'progres', role: 'status' });
  const barre = el('progress', { max: tuiles.length, value: 0, hidden: true });
  $('#sejour').replaceChildren(
    el('h2', {}, s.nom),
    el('button', { type: 'button', class: 'btn main', onclick: () => outils.partir(s) }, 'Partir : passer en mode En rando'),
    s.manques.length ? el('p', { class: 'alerte' }, `Non obtenu à la création : ${s.manques.join(', ')}. Recréez la rando avec du réseau.`) : '',
    el('h3', {}, 'Cartes hors ligne'),
    el('p', {}, `${tuiles.length} images, environ ${Math.ceil(tuiles.length * 0.045)} Mo. Détail maximal au ras du chemin, vue d’ensemble plus large.`),
    tuiles.length > MAXI
      ? el('p', { class: 'alerte' }, `Trop grand (maximum ${MAXI}). Réduisez la portion.`)
      : el('div', { class: 'actions' },
        el('button', { type: 'button', class: 'btn main', onclick: e => telechargerCartes(e.target, s.id, tuiles, barre, progres) }, 'Télécharger les cartes'),
        el('button', { type: 'button', class: 'btn', onclick: () => { arret = true; } }, 'Arrêter')),
    barre, progres,
    el('h3', {}, 'Mes nuits'),
    el('ul', { class: 'liste' }, s.refuges.length ? s.refuges.map(r => {
      const c = el('input', { type: 'checkbox', checked: s.nuits.includes(r.id), onchange: async () => {
        s.nuits = c.checked ? [...s.nuits, r.id] : s.nuits.filter(x => x !== r.id);
        await enregistrer(s);
        afficherSejour();
      } });
      return el('li', {}, el('label', { class: 'coche' }, c, el('span', {}, el('strong', {}, r.nom),
        el('small', {}, `km ${(r.km / 1000).toFixed(1)} · ${r.type}${r.places ? ` · ${r.places} places` : ''} · à ${Math.round(r.ecart)} m`))));
    }) : el('li', { class: 'vide' }, 'Aucun refuge trouvé à moins de 800 m.')),
    el('h3', {}, 'Mes étapes'),
    el('ol', { class: 'etapes' }, liste.map(e => el('li', {},
      `${km(e.metres)} · + ${e.plus} m · − ${e.moins} m · environ ${heures(e.heures)}`))),
    el('p', { class: 'note' }, 'Temps sans les pauses. Réservez les refuges gardés et vérifiez leur ouverture et la météo.'),
    el('button', { type: 'button', class: 'btn', onclick: () => {
      const a = el('a', { href: URL.createObjectURL(new Blob([gpx(s.nom, [s.ligne])], { type: 'application/gpx+xml' })), download: 'rando.gpx' });
      a.click();
    } }, 'Exporter en GPX'));
  verifier(s.id, tuiles, progres);
}

const urlTuile = t => { const [z, x, y] = t.split('/'); return src.URL_TUILE.replace('{z}', z).replace('{x}', x).replace('{y}', y); };

async function manquantes(id, tuiles) {
  const cache = await caches.open(nomTuiles(id));
  const presentes = new Set((await cache.keys()).map(r => r.url));
  return { cache, reste: tuiles.map(urlTuile).filter(u => !presentes.has(new URL(u).href)) };
}

async function verifier(id, tuiles, ou) {
  const { reste } = await manquantes(id, tuiles);
  ou.textContent = reste.length === 0 ? '✓ Cartes complètes : utilisables sans réseau.'
    : reste.length === tuiles.length ? 'Cartes pas encore téléchargées.'
      : `Incomplet : il manque ${reste.length} images sur ${tuiles.length}.`;
}

async function telechargerCartes(bouton, id, tuiles, barre, ou) {
  bouton.disabled = true;
  arret = false;
  navigator.storage?.persist?.();
  const { cache, reste } = await manquantes(id, tuiles);
  let fait = tuiles.length - reste.length, echecs = 0, plein = false;
  barre.hidden = false;
  const file = reste[Symbol.iterator]();
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (const url of file) {
      if (arret || plein) return;
      try {
        const r = await fetch(url, { mode: 'cors' });
        if (!r.ok) throw new Error(r.status);
        await cache.put(url, r);
        barre.value = ++fait;
        ou.textContent = `${fait} / ${tuiles.length}`;
      } catch (e) {
        if (e.name === 'QuotaExceededError') plein = true;
        else echecs++;
      }
    }
  }));
  barre.hidden = true;
  bouton.disabled = false;
  await verifier(id, tuiles, ou);
  if (plein) ou.textContent = 'Plus de place sur le téléphone. ' + ou.textContent;
  else if (echecs) ou.textContent += ' Relancez pour compléter.';
}

/** Un GPX venu d'ailleurs devient une rando, comme un itinéraire balisé. */
async function importer(fichier) {
  const doc = new DOMParser().parseFromString(await fichier.text(), 'application/xml');
  const segments = [...doc.querySelectorAll('trkseg, rte')].map(s =>
    [...s.querySelectorAll('trkpt, rtept')].map(p => [+p.getAttribute('lon'), +p.getAttribute('lat')])
      .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
  const morceaux = assembler(segments, 500);
  if (!morceaux.length) return dire('Aucun tracé lisible dans ce fichier.');
  const ligne = morceaux.sort((a, b) => cumul(b).at(-1) - cumul(a).at(-1))[0];
  await preparer(ligne, fichier.name.replace(/\.gpx$/i, ''));
  if (morceaux.length > 1) dire('Fichier en plusieurs morceaux : seul le plus long est gardé.');
}

export function demarrer(o) {
  outils = o;
  listerSejours();
  document.addEventListener('rando', proposerPortion);
  $('#import').addEventListener('change', e => e.target.files[0] && importer(e.target.files[0]));
  const ids = lire('rando.sejours', []).map(x => x.id);
  const id = ids.includes(lire('rando.active', null)) ? lire('rando.active', null) : ids.at(-1);
  if (id && !new URLSearchParams(location.search).has('rel')) {
    ouvrirSejour(id).then(() => { if (lire('rando.mode', '') === 'marche' && sejour) o.partir(sejour); });
  }
}
