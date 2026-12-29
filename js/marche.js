// En rando : tout fonctionne sans réseau. Position GPS, temps jusqu'au prochain point, arrivée et nuit.
import { cumul, situer, trajet, coucher } from './geo.js';
import { carte, voirBalisage, dire, lire, ecrire, el } from './app.js';

const $ = s => document.querySelector(s);
let rando = null, d = [], ici = 0, gps = null, veille = null, point = null, ecran = null, ecart = null, precision = 0;

const km = m => `${(m / 1000).toFixed(m < 10000 ? 1 : 0).replace('.', ',')} km`;
const heures = h => { const min = Math.round(h * 60); return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`; };
const horloge = date => date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const allure = () => Number($('#allure').value) || 1;

/** Les points vers lesquels on peut marcher : refuges à venir, puis l'arrivée. */
function buts() {
  const total = d.at(-1);
  return [...rando.refuges.filter(r => r.km > ici + 50 && r.km < total - 50)
    .map(r => ({ nom: r.nom, km: r.km, ecart: r.ecart, nuit: rando.nuits.includes(r.id) })),
  { nom: 'Arrivée', km: total, ecart: 0, nuit: false }];
}

function carteBut(titre, but) {
  const t = trajet(rando.profil, ici, but.km, allure());
  const arrivee = new Date(Date.now() + t.heures * 3600000);
  const soleil = coucher(rando.ligne[0], arrivee);
  const tard = soleil && (arrivee > soleil || arrivee.toDateString() !== new Date().toDateString());
  return el('div', { class: tard ? 'but tard' : 'but' },
    el('small', {}, titre), el('strong', {}, but.nom),
    el('p', { class: 'temps' }, heures(t.heures), el('span', {}, `arrivée vers ${horloge(arrivee)}`)),
    el('p', {}, `${km(t.metres)}${t.connu ? ` · + ${t.plus} m · − ${t.moins} m` : ' · relief inconnu'}${but.ecart > 80 ? ` · puis ${Math.round(but.ecart)} m hors tracé` : ''}`),
    tard && el('p', {}, `⚠ Après le coucher du soleil (${horloge(soleil)}).`));
}

function afficher() {
  if (!rando) return;
  const liste = buts();
  const prochain = liste[0], nuit = liste.find(b => b.nuit), fin = liste.at(-1);
  const soir = coucher(rando.ligne[0]);
  const loin = ecart !== null && ecart > Math.max(60, precision * 1.5);
  const bandeau = $('#bandeau');
  bandeau.hidden = false;
  bandeau.classList.toggle('loin', loin);
  bandeau.textContent = ecart === null
    ? (veille === null ? 'GPS arrêté : touchez le tracé pour vous situer.' : 'Recherche du GPS…')
    : loin ? `⚠ Hors du tracé : ${Math.round(ecart)} m (précision ${Math.round(precision)} m)` : 'Vous êtes sur le tracé.';
  $('#tableau').replaceChildren(
    carteBut('Prochain point', prochain),
    ...(nuit && nuit !== prochain ? [carteBut('Ce soir', nuit)] : []),
    ...(fin !== prochain && fin !== nuit ? [carteBut('Fin de la rando', fin)] : []),
    el('p', { class: 'note' }, `Parcouru : ${km(ici)} sur ${km(d.at(-1))}.`, soir ? ` Coucher du soleil : ${horloge(soir)}.` : '',
      ' Temps sans les pauses.'));
}

function placer(p) {
  point ??= L.circleMarker([p[1], p[0]], { radius: 9, color: '#fff', weight: 3, fillColor: '#1668d9', fillOpacity: 1 }).addTo(carte);
  point.setLatLng([p[1], p[0]]).addTo(carte);
}

function suivre() {
  if (veille !== null) return arreter();
  if (!navigator.geolocation) return $('#bandeau').textContent = 'Pas de GPS sur cet appareil.';
  $('#gps').setAttribute('aria-pressed', 'true');
  let premier = true;
  veille = navigator.geolocation.watchPosition(({ coords }) => {
    gps = [coords.longitude, coords.latitude];
    precision = coords.accuracy;
    const s = situer(rando.ligne, d, gps, ecart === null ? (ici || null) : ici);
    ecart = s.ecart;
    // Loin du tracé, on garde le dernier avancement connu au lieu d'en inventer un.
    if (s.ecart < 300) { ici = s.km; ecrire('rando.avancement', { id: rando.id, km: ici }); }
    placer(gps);
    if (premier) carte.setView([gps[1], gps[0]], 16);
    premier = false;
    afficher();
  }, erreur => {
    // Sans réseau, le premier point GPS peut être long : seul un refus arrête le suivi.
    if (erreur.code === erreur.PERMISSION_DENIED) { arreter(); $('#bandeau').textContent = 'GPS refusé : autorisez la localisation.'; }
    const b = $('#bandeau');
    b.classList.remove('loin');
    b.textContent = 'Signal GPS faible : recherche en cours…';
  }, { enableHighAccuracy: true, maximumAge: 5000 });
  // Garder l'écran allumé tant que le suivi tourne : le GPS d'une page web s'arrête écran éteint.
  navigator.wakeLock?.request('screen').then(v => { ecran = v; }).catch(() => {});
  afficher();
}

function arreter() {
  if (veille !== null) navigator.geolocation.clearWatch(veille);
  veille = null;
  ecart = null;
  ecran?.release().catch(() => {});
  $('#gps').setAttribute('aria-pressed', 'false');
  afficher();
}

export function partir(s) {
  rando = s;
  d = cumul(s.ligne);
  const garde = lire('rando.avancement', null);
  ici = garde?.id === s.id ? garde.km : 0;
  ecrire('rando.mode', 'marche');
  mode('marche');
  carte.fitBounds(L.latLngBounds(s.ligne.map(p => [p[1], p[0]])), { padding: [30, 30] });
  dire('');
  afficher();
}

function mode(nom) {
  document.body.dataset.mode = nom;
  for (const b of document.querySelectorAll('[data-mode-choix]')) b.setAttribute('aria-pressed', b.dataset.modeChoix === nom);
  voirBalisage(nom !== 'marche');
  carte.invalidateSize();
}

export function demarrer() {
  $('#gps').addEventListener('click', suivre);
  $('#allure').value = lire('rando.allure', '1');
  $('#allure').addEventListener('change', () => { ecrire('rando.allure', $('#allure').value); afficher(); });
  for (const b of document.querySelectorAll('[data-mode-choix]')) {
    b.addEventListener('click', async () => {
      if (b.dataset.modeChoix === 'preparer') {
        arreter();
        ecrire('rando.mode', 'preparer');
        $('#bandeau').hidden = true;
        return mode('preparer');
      }
      const id = lire('rando.active', null);
      const r = id && await (await caches.open('rando-sejours')).match(`./sejours/${id}.json`);
      if (r) partir(await r.json());
      else dire('Préparez d’abord une rando : cherchez-la puis « Créer ma rando ».');
    });
  }
  // Sans GPS, un appui sur le tracé sert de position.
  carte.on('click', e => {
    if (document.body.dataset.mode !== 'marche' || veille !== null || !rando) return;
    const s = situer(rando.ligne, d, [e.latlng.lng, e.latlng.lat]);
    ici = s.km;
    ecrire('rando.avancement', { id: rando.id, km: ici });
    placer([e.latlng.lng, e.latlng.lat]);
    afficher();
  });
  // L'écran peut se rallumer après un appel : reprendre le maintien.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && veille !== null) navigator.wakeLock?.request('screen').then(v => { ecran = v; }).catch(() => {});
    if (!document.hidden) afficher();
  });
  setInterval(afficher, 60000);
}
