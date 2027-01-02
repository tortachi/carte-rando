// L'appli publiée démarre, marche sans réseau, et résiste aux données abîmées. Aucun service extérieur n'est appelé.
import { expect, test, type Page } from '@playwright/test';

const pannes: string[] = [];
test.beforeEach(async ({ context, page }) => {
  pannes.length = 0;
  await context.route((u) => u.hostname !== 'localhost', (r) => r.abort());
  page.on('pageerror', (e) => pannes.push(e.message));
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) pannes.push(m.text()); });
  await page.goto('/');
  await expect(page.getByText('Aucune rando préparée.')).toBeVisible();
});
test.afterEach(() => expect(pannes).toEqual([]));

const pretHorsLigne = (page: Page) => page.evaluate(async () => {
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller) await new Promise((ok) => navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true }));
});
const importer = (page: Page, name: string, contenu: string) =>
  page.locator('input[accept*=".gpx"]').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(contenu) });
const partage = (rando: object) => JSON.stringify({ format: 'carte-rando', version: 1, rando: { nom: 'Essai', ligne: [[6.8, 45.4], [6.82, 45.41]], profil: [{ d: 0, alt: 1000 }, { d: 2000, alt: 1200 }], pois: [], nuits: [], manques: [], ...rando } });

test('une rando reçue s’ouvre, puis se rouvre en marche sans réseau', async ({ page, context }) => {
  await importer(page, 'a.json', partage({}));
  await expect(page.getByRole('heading', { name: 'Essai' })).toBeVisible();
  await pretHorsLigne(page);
  await page.getByRole('button', { name: 'En rando', exact: true }).click();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('Fin de la rando')).toBeVisible();
});

test('les randos passent avant la recherche, trois d’abord', async ({ page }) => {
  for (const nom of ['Un', 'Deux', 'Trois', 'Quatre']) {
    await importer(page, 'a.json', partage({ nom }));
    await expect(page.getByRole('heading', { name: nom, exact: true })).toBeVisible();
    await page.getByRole('button', { name: '← Mes randos' }).click();
  }
  await expect(page.locator('.randos li')).toHaveCount(3);
  const haut = async (role: 'heading' | 'searchbox', name: string) => (await page.getByRole(role, { name, exact: true }).boundingBox())!.y;
  expect(await haut('heading', 'Mes randos')).toBeLessThan(await haut('searchbox', 'Nom d’une randonnée'));
  await page.getByRole('button', { name: 'Voir toutes mes randos (4)' }).click();
  await expect(page.locator('.randos li')).toHaveCount(4);
});

test('un lien reçu ouvre le parcours, sans quitter la rando en cours', async ({ page, context }) => {
  await context.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t: string) => { (window as unknown as { copie: string }).copie = t; return Promise.resolve(); } } }));
  await page.reload();
  await importer(page, 'a.json', partage({ nom: 'Tour du lac (2 km)', depart: '2027-07-10' }));
  await expect(page.getByRole('heading', { name: 'Tour du lac (2 km)' })).toBeVisible();
  await page.locator('#prep-fichiers > summary, #prep-fichiers summary').first().click();
  await page.getByRole('button', { name: 'Partager par lien' }).click();
  await expect(page.getByText('✓ Lien copié.')).toBeVisible();
  const lien = await page.evaluate(() => (window as unknown as { copie: string }).copie);
  await page.getByRole('button', { name: 'En rando', exact: true }).click();
  // Appli déjà ouverte : seul le « # » change.
  await page.evaluate((l) => { location.href = l; }, lien);
  await expect(page.getByRole('button', { name: 'Créer ma rando' })).toBeVisible();
  await expect(page.getByText('Tour du lac').first()).toBeVisible();
  expect(page.url()).not.toContain('#');
  // Refermée sans rien créer, l'appli retrouve la rando en cours.
  await page.reload();
  await expect(page.getByText('Fin de la rando')).toBeVisible();
  // Depuis une page vide, comme un vrai lien : recharger croiserait l'appli qui nettoie son adresse.
  await page.goto('about:blank');
  await page.goto('/' + lien.slice(lien.indexOf('#'), -3));
  await expect(page.getByText('Ce lien est incomplet')).toBeVisible();
});

test('un lien collé dans la recherche ouvre le parcours', async ({ page }) => {
  const champ = page.getByRole('searchbox', { name: 'Nom d’une randonnée' });
  await champ.fill('Regarde : http://localhost/#rando=1&nom=Balade&n=2&t=gg');
  await champ.press('Enter');
  await expect(page.getByText('Ce lien est incomplet')).toBeVisible();
});

test('un GPX devient une rando', async ({ page }) => {
  await importer(page, 'a.gpx', '<gpx><trk><name>Balade</name><trkseg><trkpt lat="45.4" lon="6.8"><ele>1000</ele></trkpt><trkpt lat="45.41" lon="6.82"><ele>1200</ele></trkpt></trkseg></trk></gpx>');
  await page.getByRole('button', { name: 'Créer ma rando' }).click();
  await expect(page.getByRole('heading', { name: /^Balade \(/ })).toBeVisible({ timeout: 20_000 });
});

test('les fichiers démesurés sont refusés et l’appli répond toujours', async ({ page }) => {
  await importer(page, 'a.json', partage({ ligne: Array.from({ length: 2000 }, (_, i) => [i % 2 ? 170 : -170, -60 + i * 0.06]) }));
  await expect(page.getByText('Fichier illisible')).toBeVisible();
  await importer(page, 'a.gpx', '<gpx><trk><trkseg><trkpt lat="89.99" lon="2"/><trkpt lat="90" lon="2"/></trkseg></trk></gpx>');
  await expect(page.getByText('Fichier illisible')).toBeVisible();
  await expect(page.getByText('Aucune rando préparée.')).toBeVisible();
});

test('une rando déjà abîmée dans la base s’ouvre sans réseau', async ({ page, context }) => {
  await importer(page, 'a.json', partage({}));
  await expect(page.getByRole('heading', { name: 'Essai' })).toBeVisible();
  await pretHorsLigne(page);
  await context.setOffline(true);
  await page.evaluate(() => new Promise<void>((ok, ko) => {
    const q = indexedDB.open('carte-rando');
    q.onsuccess = () => {
      const t = q.result.transaction('randonnees', 'readwrite');
      const s = t.objectStore('randonnees');
      const tout = s.getAll();
      tout.onsuccess = () => s.put({ ...tout.result[0], pois: [{ id: '5', type: 'refuge', detail: 'cabane', position: [6.81, 45.405], d: 900, ecart: 20 }] });
      t.oncomplete = () => { q.result.close(); ok(); };
      t.onerror = () => ko(new Error(String(t.error)));
    };
  }));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Essai' })).toBeVisible();
  await expect(page.getByText('L’affichage s’est arrêté')).toHaveCount(0);
});

test('les cartes se téléchargent, et l’écran n’est jamais bloqué', async ({ page, context }) => {
  const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
  await context.route((u) => u.hostname === 'data.geopf.fr' && /GetTile/i.test(u.search), (r) => r.fulfill({ contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: image }));
  await importer(page, 'a.json', partage({ ligne: [[6.8, 45.4], [6.803, 45.402]] }));
  // Le bouton est dans une partie repliée, que l'on ouvre d'abord.
  const lancer = page.getByRole('button', { name: 'Télécharger les cartes', includeHidden: true });
  await lancer.evaluate((b) => b.closest('details')!.setAttribute('open', ''));
  await lancer.click();
  await expect(page.getByText('✓ Cartes complètes').filter({ visible: true }).first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: '← Mes randos' })).toBeEnabled();
});

test('toucher la carte hors du tracé donne aux secours l’endroit touché', async ({ page }) => {
  await importer(page, 'a.json', partage({ ligne: Array.from({ length: 101 }, (_, i) => [6.8 + i * 0.001, 45.4]) }));
  await page.getByRole('button', { name: 'En rando', exact: true }).click();
  const carte = (await page.locator('.carte').boundingBox())!;
  await page.mouse.click(carte.x + carte.width * 0.3, carte.y + carte.height * 0.3);
  await page.getByText('Secours et repli').click();
  await expect(page.getByText('Position que vous avez indiquée sur la carte')).toBeVisible();
  const [lat] = (await page.locator('p.coordonnees').textContent())!.split(',').map(Number);
  expect(lat).toBeGreaterThan(45.405);
  await expect(page.getByText(/ces temps partent du point du tracé le plus proche/)).toBeVisible();
});

test('petit téléphone : le 112 est à un appui, d’où que l’on soit dans l’écran', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await importer(page, 'a.json', partage({}));
  await page.getByRole('button', { name: 'En rando', exact: true }).click();
  const sos = page.getByRole('button', { name: /SOS/ });
  const appel = page.getByRole('link', { name: 'Appeler le 112' }).filter({ visible: true });
  await expect(sos).toBeInViewport({ ratio: 1 });
  await page.locator('.panneau').evaluate((p) => p.scrollTo(0, p.scrollHeight));
  await expect(sos).toBeInViewport({ ratio: 1 });
  await sos.click();
  await expect(appel).toBeInViewport({ ratio: 1 });
  // Le bandeau collé en haut ne doit pas couvrir le bouton : un vrai appui l'atteint.
  await appel.click({ trial: true });
});

test('petit téléphone : le refus de créer une rando se lit à côté du bouton', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const points = Array.from({ length: 50 }, (_, i) => `<trkpt lat="45.4" lon="${6.8 + i * 0.001}"/>`).join('');
  await importer(page, 'a.gpx', `<gpx><trk><name>Essai</name><trkseg>${points}</trkseg></trk></gpx>`);
  await page.getByLabel('au km').fill('0.1');
  await page.getByRole('button', { name: 'Créer ma rando' }).click();
  await expect(page.getByText('Choisissez une portion d’au moins 200 m.')).toBeInViewport({ ratio: 1 });
});

// Sans service worker : ses requêtes échappent au blocage des services extérieurs, et de vrais repères arriveraient en route.
test.describe('repères de la carte', () => {
  test.use({ serviceWorkers: 'block' });
  test('vus de loin, les repères ne se chevauchent plus ; de près, ils sont tous là', async ({ page }) => {
    const ligne = Array.from({ length: 101 }, (_, i) => [6.8 + i * 0.001, 45.4]);
    const lieux = Array.from({ length: 60 }, (_, i) => ({ id: `l${i}`, nom: `Lieu ${i}`, nature: 'Cascade', categorie: 'nature', position: [6.8 + i * 0.0016, 45.4005], d: i * 125, ecart: 40 }));
    // À la même longitude qu'un lieu montré, mais bien plus au nord : il ne le touche pas.
    const gares = [{ id: 'g', nom: 'Gare', type: 'train', position: [6.8, 45.43], d: 0, ecart: 3300 }];
    await importer(page, 'a.json', partage({ ligne, lieux, gares }));
    const reperes = page.locator('.repere:visible');
    await expect(page.locator('.repere')).toHaveCount(61);
    const loin = await reperes.count();
    expect(loin).toBeGreaterThan(3);
    expect(loin).toBeLessThan(20);
    const places = await reperes.evaluateAll((l) => l.map((e) => { const { x, y } = e.getBoundingClientRect(); return { x, y }; }));
    expect(places.filter((a, i) => places.some((b, j) => j > i && Math.hypot(a.x - b.x, a.y - b.y) < 28))).toEqual([]);
    await page.getByRole('button', { name: 'Agrandir la carte' }).click();
    await expect.poll(() => reperes.count()).toBeGreaterThan(loin);
  });
});

test('« En rando » sans rando ouverte dit quoi faire', async ({ page }) => {
  await page.goto('/');
  const bouton = page.getByRole('button', { name: 'En rando', exact: true });
  await expect(bouton).toHaveAttribute('aria-disabled', 'true');
  await bouton.press('Enter');
  await expect(page.getByRole('alert')).toContainText('Ouvrez d’abord une rando');
  await page.getByRole('button', { name: 'Tracer Sur la carte' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await bouton.press('Enter');
  await expect(page.getByRole('alert')).toContainText('votre tracé');
});

test('téléphone couché : la carte et le panneau sont côte à côte', async ({ page }) => {
  await importer(page, 'a.json', partage({}));
  for (const [width, height] of [[667, 375], [844, 390]] as const) {
    await page.setViewportSize({ width, height });
    for (const mode of ['Préparer', 'En rando']) {
      await page.getByRole('button', { name: mode, exact: true }).click();
      const [carte, panneau] = [(await page.locator('.zone').boundingBox())!, (await page.locator('.panneau').boundingBox())!];
      expect(carte.height).toBeGreaterThan(height * 0.8);
      expect(carte.width).toBeGreaterThanOrEqual(width / 2 - 1);
      expect(panneau.x + panneau.width).toBeLessThanOrEqual(carte.x + 1);
    }
  }
});

test('la poignée agrandit la carte, et la hauteur choisie est gardée', async ({ page }) => {
  await importer(page, 'a.json', partage({}));
  await expect(page.getByRole('heading', { name: 'Essai' })).toBeVisible();
  const poignee = page.locator('.poignee');
  const hauteur = async () => (await page.locator('.zone').boundingBox())!.height;
  const moitie = await hauteur();
  await poignee.click();
  await expect.poll(hauteur).toBeGreaterThan(moitie * 1.4);
  await expect(page.locator('.leaflet-control-attribution')).toBeInViewport({ ratio: 1 });
  await poignee.click();
  await expect.poll(async () => Math.abs((await hauteur()) - moitie)).toBeLessThan(3);
  // Glissée jusqu'en bas : le panneau garde de quoi se lire et se reprendre.
  const p = (await poignee.boundingBox())!;
  await page.mouse.move(p.x + p.width / 2, p.y + p.height / 2);
  await page.mouse.down();
  await page.mouse.move(p.x + p.width / 2, p.y + 120, { steps: 5 });
  await page.mouse.up();
  const choisie = await hauteur();
  expect(Math.abs(choisie - moitie - 107)).toBeLessThan(12);
  await page.reload();
  await expect.poll(async () => Math.abs((await hauteur()) - choisie)).toBeLessThan(6);
  await poignee.press('ArrowUp');
  await expect.poll(hauteur).toBeLessThan(choisie - 40);
  // En marche : hauteur à part, et le SOS reste à l'écran même avec la plus grande carte.
  await page.getByRole('button', { name: 'En rando', exact: true }).click();
  await expect.poll(async () => Math.abs((await hauteur()) - moitie)).toBeLessThan(3);
  for (let i = 0; i < 6; i++) await poignee.press('ArrowDown');
  await expect(page.getByRole('button', { name: /^SOS/ })).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(page.getByRole('button', { name: /^SOS/ })).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(poignee).toBeHidden();
});

test('au clavier : passer la carte, et le titre du nouvel écran prend la suite', async ({ page }) => {
  await importer(page, 'a.json', partage({}));
  await expect(page.getByRole('heading', { name: 'Essai' })).toBeVisible();
  // Le bouton est le tout premier de la page, juste avant le titre.
  await page.getByRole('heading', { name: 'Carte rando' }).click();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('button', { name: 'Passer la carte' })).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: '← Mes randos' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Mes randos' })).toBeFocused();
  await page.locator('.randos .choix').first().press('Enter');
  await expect(page.getByRole('heading', { name: 'Essai' })).toBeFocused();
  await page.getByRole('button', { name: /^Partir/ }).press('Enter');
  await expect(page.getByRole('region', { name: 'Guidage' })).toBeFocused();
});

test('un repère se pose sur la carte, puis en marche à la position GPS, et survit à la fermeture', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ longitude: 6.81, latitude: 45.4, accuracy: 10 });
  await importer(page, 'a.json', partage({ ligne: Array.from({ length: 101 }, (_, i) => [6.8 + i * 0.001, 45.4]) }));
  await page.locator('#prep-reperes > summary').click();
  const preparer = page.locator('#prep-reperes');
  await preparer.getByLabel('Ce que c’est').selectOption('sec');
  await preparer.getByLabel('Note (facultative)').fill('Fontaine du col');
  await preparer.getByRole('button', { name: 'Placer sur la carte' }).click();
  await expect(preparer.getByText('Touchez l’endroit sur la carte.')).toBeVisible();
  const carte = (await page.locator('.carte').boundingBox())!;
  await page.mouse.click(carte.x + carte.width * 0.6, carte.y + carte.height * 0.6);
  await expect(preparer.getByText('🚱 Fontaine du col')).toBeVisible();
  await expect(page.locator('.repere.mien')).toHaveCount(1);
  await page.getByRole('button', { name: 'En rando', exact: true }).click();
  await page.getByRole('button', { name: 'Me situer' }).click();
  await page.locator('#nav-reperes > summary').click();
  const marche = page.locator('#nav-reperes');
  await marche.getByLabel('Ce que c’est').selectOption('danger');
  await marche.getByRole('button', { name: 'Poser ici' }).click();
  await expect(marche.getByText('⚠️ Danger').first()).toBeVisible();
  await expect(page.locator('.repere.mien')).toHaveCount(2);
  await page.reload();
  await expect(page.locator('.repere.mien')).toHaveCount(2);
});

test('un proche prévenu est rappelé en marche ; la trace marchée entre dans les chiffres', async ({ page, context }) => {
  await context.grantPermissions(['geolocation', 'clipboard-write']);
  await context.setGeolocation({ longitude: 6.8, latitude: 45.4, accuracy: 8 });
  await importer(page, 'a.json', partage({ ligne: Array.from({ length: 101 }, (_, i) => [6.8 + i * 0.001, 45.4]) }));
  await page.locator('#prep-prevenir > summary').click();
  await page.locator('#prep-prevenir').getByRole('button', { name: 'Copier' }).click();
  await expect(page.getByText(/Message copié/)).toBeVisible();
  await page.getByRole('button', { name: 'En rando', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Proche prévenu' })).toBeVisible();
  await page.getByRole('button', { name: 'Me situer' }).click();
  for (let i = 1; i <= 12; i++) {
    await context.setGeolocation({ longitude: 6.8 + i * 0.001, latitude: 45.4, accuracy: 8 });
    await page.waitForTimeout(150);
  }
  await page.getByRole('button', { name: /C’est fait/ }).click();
  await expect(page.getByRole('region', { name: 'Proche prévenu' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Préparer', exact: true }).click();
  await page.getByRole('button', { name: '← Mes randos' }).click();
  await page.getByText('Mes randos en chiffres').click();
  await expect(page.locator('.bilan')).toContainText(/1 rando, 1 jour/);
});

test('le GPS ne s’allume que pour se situer, et la position reste après', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 45.4, longitude: 6.81, accuracy: 8 });
  await importer(page, 'a.json', partage({ ligne: droite, depart: new Date().toLocaleDateString('sv'), difficulte: { metres: [0, 0, 0, 3000, 0, 0], passages: [{ type: 'sentier', niveau: 4, de: 500, a: 3500, position: [6.81, 45.4] }] } }));
  await expect(page.locator('.chiffres')).toContainText('Très difficile');
  await page.locator('.chiffres').scrollIntoViewIfNeeded();
  await photo(page, 'temps-difficulte');
  await page.getByRole('button', { name: 'En rando', exact: true }).click();
  await expect(page.getByText(/^GPS éteint/)).toBeVisible();
  await photo(page, 'marche-eteint');
  await page.getByRole('button', { name: 'Me situer' }).click();
  await expect(page.getByText(/^Sur le tracé/)).toBeVisible();
  await expect(page.locator('.but.principal')).toBeVisible();
  await photo(page, 'marche-allume');
  await page.getByRole('button', { name: /Éteindre le GPS/ }).click();
  await expect(page.getByRole('button', { name: 'Me situer' })).toBeVisible();
  await expect(page.getByText(/^Parcouru : 0,8 km/)).toBeVisible();
  // Rouverte, l'appli dit d'où viennent ses distances, sans rallumer le GPS.
  await page.reload();
  await expect(page.getByText(/^GPS éteint. Dernière position il y a 1 min/)).toBeVisible();
  await expect(page.locator('path[fill="#6b6b6b"]')).toHaveCount(1);
  // La carte déplacée revient à la position au prochain appui.
  const carte = (await page.locator('.carte').boundingBox())!;
  await page.mouse.move(carte.x + 200, carte.y + 250);
  await page.mouse.down();
  await page.mouse.move(carte.x + 20, carte.y + 250, { steps: 5 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Me situer' }).click();
  await expect.poll(async () => {
    const p = await page.locator('path[fill="#e8590c"]').boundingBox();
    return p === null ? Infinity : Math.round(Math.abs(p.x + p.width / 2 - carte.x - carte.width / 2));
  }).toBeLessThan(5);
});

test('hors du tracé et sans réseau, l’appli y ramène par les sentiers', async ({ page, context }) => {
  const troncon = (id: string, points: number[][]) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: points.map(([x, y]) => [x, y, 1000]) }, properties: { cleabs: id, nature: 'Sentier', importance: '6' } });
  const reseau = [troncon('a', [[6.8, 45.4], [6.82, 45.4]]), troncon('b', [[6.82, 45.4], [6.88, 45.4]]), troncon('c', [[6.82, 45.4], [6.82, 45.41], [6.84, 45.41]])];
  await context.route((u) => u.hostname === 'data.geopf.fr' && u.pathname.includes('wfs'), (r) => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { type: 'FeatureCollection', features: decodeURIComponent(r.request().url()).includes('troncon_de_route') ? reseau : [] } }));
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 45.41, longitude: 6.83, accuracy: 8 });
  await importer(page, 'a.json', partage({ ligne: droite }));
  await expect.poll(() => page.evaluate(() => new Promise((ok) => {
    const o = indexedDB.open('carte-rando');
    o.onsuccess = () => { const q = o.result.transaction('valeurs').objectStore('valeurs').getAllKeys(); q.onsuccess = () => { o.result.close(); ok(q.result.some((k) => String(k).startsWith('sentiers:'))); }; };
  })), { timeout: 20_000 }).toBe(true);
  await pretHorsLigne(page);
  await page.getByRole('button', { name: 'En rando', exact: true }).click();
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Me situer' }).click();
  await page.getByRole('button', { name: 'Rejoindre le tracé par les sentiers' }).click();
  const retour = page.getByRole('region', { name: 'Rejoindre le tracé' });
  await expect(retour).toContainText('Au plus vite');
  await expect(retour).toContainText(/Encore 1,9 km avant le tracé/);
  await expect(page.locator('path[stroke="#a32015"][stroke-width="5"]')).toHaveCount(1);
  // Tout le chemin se voit, même demandé pendant que la carte s'approchait de la position.
  await expect.poll(async () => {
    const [c, l] = [(await page.locator('.carte').boundingBox())!, (await page.locator('path[stroke="#a32015"][stroke-width="5"]').boundingBox())!];
    return l.x >= c.x && l.y >= c.y && l.x + l.width <= c.x + c.width && l.y + l.height <= c.y + c.height && l.height > 60;
  }).toBe(true);
  await page.waitForTimeout(500);
  await photo(page, 'rejoindre');
  // De retour sur le tracé : le chemin s'efface de lui-même.
  await context.setGeolocation({ latitude: 45.4, longitude: 6.82, accuracy: 8 });
  await expect(retour).toHaveCount(0);
  await expect(page.locator('path[stroke="#a32015"][stroke-width="5"]')).toHaveCount(0);
});

test.describe('vue 3D', () => {
  const ligne = Array.from({ length: 41 }, (_, i) => [6.8 + i * 0.001, 45.4 + i * 0.0005]);
  const TRACE: [number, number, number] = [180, 35, 90];
  const CARTE: [number, number, number] = [40, 90, 200];
  const ouvrir = async (page: Page) => {
    await page.getByRole('button', { name: 'Vue 3D' }).click();
    return page.getByRole('dialog', { name: 'Vue 3D du parcours' });
  };
  /** Ce que l'on voit vraiment, et non ce que la page annonce : part de l'écran proche d'une couleur, et part des colonnes où elle manque entre ses deux bouts. */
  const voir = async (page: Page, couleur: [number, number, number]) => {
    const image = (await page.locator('.vue3d .scene').screenshot()).toString('base64');
    return page.evaluate(async ([b64, [r, v, b]]) => {
      const octets = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([octets], { type: 'image/png' }));
      const toile = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
      toile.drawImage(bitmap, 0, 0);
      const { data } = toile.getImageData(0, 0, bitmap.width, bitmap.height);
      let n = 0;
      const colonnes = new Set<number>();
      for (let i = 0; i < data.length; i += 4) if (Math.abs(data[i]! - r) + Math.abs(data[i + 1]! - v) + Math.abs(data[i + 2]! - b) < 60) {
        n++;
        colonnes.add((i / 4) % bitmap.width);
      }
      const bouts = [...colonnes].sort((x, y) => x - y);
      return { part: n / (data.length / 4), trous: n ? 1 - colonnes.size / (bouts.at(-1)! - bouts[0]! + 1) : 0 };
    }, [image, couleur] as const);
  };

  test('sans relief, elle dit quoi faire et se ferme', async ({ page }) => {
    await importer(page, 'a.json', partage({ ligne }));
    const vue = await ouvrir(page);
    await expect(vue.getByRole('status')).toContainText('Relief pas encore sur le téléphone');
    await vue.getByRole('button', { name: 'Fermer' }).click();
    await expect(vue).toHaveCount(0);
  });

  test('le parcours se dessine sur la carte et le relief, se survole, puis se rouvre sans réseau', async ({ page, context }) => {
    test.slow(); // sans carte graphique, la 3D se calcule au processeur
    // Relief de 1 000 à 1 500 m au format de l'IGN, et des images de carte toutes bleues.
    const altitudes = Buffer.from(Float32Array.from({ length: 256 * 256 }, (_, i) => 1250 + 250 * Math.sin(i / 256 / 5)).buffer);
    const bleue = Buffer.from(await page.evaluate(async () => {
      const toile = new OffscreenCanvas(256, 256);
      const dessin = toile.getContext('2d')!;
      dessin.fillStyle = 'rgb(40, 90, 200)';
      dessin.fillRect(0, 0, 256, 256);
      return [...new Uint8Array(await (await toile.convertToBlob()).arrayBuffer())];
    }));
    await context.route((u) => u.hostname === 'data.geopf.fr' && /GetTile/i.test(u.search), (r) =>
      r.fulfill({ headers: { 'access-control-allow-origin': '*' }, ...(r.request().url().includes('ELEVATION') ? { contentType: 'image/x-bil', body: altitudes } : { contentType: 'image/png', body: bleue }) }));
    await importer(page, 'a.json', partage({ ligne }));
    await expect.poll(() => page.evaluate(() => new Promise<number>((ok, ko) => {
      const q = indexedDB.open('carte-rando');
      q.onerror = () => ko(new Error('base illisible'));
      q.onsuccess = () => {
        const n = q.result.transaction('relief').objectStore('relief').count();
        n.onsuccess = () => { q.result.close(); ok(n.result); };
      };
    })), { timeout: 20_000 }).toBeGreaterThan(5);

    const vue = await ouvrir(page);
    const survoler = vue.getByRole('button', { name: '▶ Survoler' });
    await expect(survoler).toBeVisible({ timeout: 20_000 });
    await expect(vue.getByRole('status')).toHaveCount(0);
    await expect.poll(async () => (await voir(page, TRACE)).part, { timeout: 10_000 }).toBeGreaterThan(0.001);
    await expect.poll(async () => (await voir(page, CARTE)).part, { timeout: 10_000 }).toBeGreaterThan(0.3);
    // Les crêtes cachent des bouts du tracé : à plat, il serait d'un seul tenant.
    await expect.poll(async () => (await voir(page, TRACE)).trous, { timeout: 10_000 }).toBeGreaterThan(0.2);

    await survoler.click();
    await vue.getByRole('button', { name: 'Arrêter le survol' }).click();
    await expect(survoler).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(vue).toHaveCount(0);

    await context.setOffline(true);
    await ouvrir(page);
    await expect(survoler).toBeVisible({ timeout: 20_000 });
    await expect.poll(async () => (await voir(page, TRACE)).trous, { timeout: 10_000 }).toBeGreaterThan(0.2);
  });
});

test('le panorama nomme les sommets, sans réseau une fois le relief lu', async ({ page, context }) => {
  // Relief de l'IGN remplacé par un plateau à 1000 m ; les autres services ne répondent pas.
  const plateau = Buffer.from(new Float32Array(256 * 256).fill(1000).buffer);
  await context.route((u) => u.hostname === 'data.geopf.fr' && u.search.includes('ELEVATIONGRIDCOVERAGE'), (r) => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, body: plateau }));
  await importer(page, 'a.json', partage({ sommets: [{ nom: 'Mont Essai', position: [6.9, 45.45], alt: 3000, rang: 3 }, { nom: 'Trop loin', position: [7.5, 45.45], alt: 4000, rang: 1 }] }));
  await expect(page.getByText(/Non mis à jour/).first()).toBeAttached({ timeout: 20_000 });
  await page.getByRole('button', { name: 'En rando', exact: true }).click();
  await context.setOffline(true);
  await page.getByText('Quels sont ces sommets ?').click();
  await expect(page.locator('.panorama text', { hasText: 'Mont Essai' })).toBeAttached();
  await expect(page.getByText('Trop loin')).toHaveCount(0);
  await page.getByText('Tous les sommets visibles (1)').click();
  await expect(page.getByText(/3000 m environ · nord-est · à/)).toBeVisible();
});

const photo = async (page: Page, nom: string) => { if (process.env.PHOTOS) await page.screenshot({ path: `${process.env.PHOTOS}/${nom}.png` }); };
const droite = Array.from({ length: 101 }, (_, i) => [6.8 + i * 0.001, 45.4] as [number, number]);

test('passages délicats lus dans OpenStreetMap, puis annoncés en marche ; la réservation se note', async ({ page, context }) => {
  const voie = (tags: object, de: number, a: number) => ({ type: 'way', id: de, tags: { highway: 'path', ...tags }, geometry: [{ lon: 6.8 + de / 1000, lat: 45.4 }, { lon: 6.8 + a / 1000, lat: 45.4 }] });
  await context.route((u) => u.hostname.includes('overpass'), (r) => {
    const geom = decodeURIComponent(r.request().url() + (r.request().postData() ?? '')).includes('geom');
    return r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { elements: geom ? [voie({ sac_scale: 'mountain_hiking' }, 0, 60), voie({ sac_scale: 'alpine_hiking' }, 60, 75), voie({ ladder: 'yes' }, 3, 4)] : [] } });
  });
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ longitude: 6.8005, latitude: 45.4, accuracy: 8 });
  await importer(page, 'a.json', partage({ ligne: droite, depart: '2027-07-10', nuits: ['g'], pois: [{ id: 'g', nom: 'Refuge du Test', type: 'refuge', detail: 'refuge gardé', position: [6.85, 45.4], d: 3900, ecart: 0 }] }));
  await expect(page.locator('#prep-difficulte')).toContainText('T4, sentier alpin', { timeout: 20_000 });
  await expect(page.locator('#prep-difficulte')).toContainText('Échelle ou barreaux');
  await page.locator('#prep-difficulte').evaluate((e) => { for (let p = e.closest('details'); p; p = p.parentElement!.closest('details')) p.open = true; e.scrollIntoView(); });
  await photo(page, 'difficulte');
  const resa = page.locator('#prep-reservations');
  await resa.locator('summary').first().click();
  await resa.getByLabel('Réservation à Refuge du Test').selectOption('reserve');
  await resa.getByLabel('Prix à Refuge du Test').fill('62');
  await resa.getByLabel('Note pour Refuge du Test').fill('Deux lits, dîner à 19 h');
  await resa.getByLabel('Note pour Refuge du Test').blur();
  await expect(resa).toContainText('Total : 62 €');
  await resa.evaluate((e) => e.scrollIntoView());
  await photo(page, 'reservations');
  await page.getByRole('button', { name: 'En rando', exact: true }).click();
  await expect(page.getByText(/✓ Réservé.*Deux lits/)).toBeVisible();
  await page.getByRole('button', { name: 'Me situer' }).click();
  await expect(page.locator('#nav-delicats .alerte')).toContainText('Échelle ou barreaux dans');
  await photo(page, 'marche-delicat');
});

test('un long GR se marche en plusieurs fois', async ({ page, context }) => {
  // 100 km vers l'est ; les autres services ne répondent pas.
  const [x, y] = [757_000, 5_680_000];
  await context.route((u) => u.hostname === 'hiking.waymarkedtrails.org', (r) => r.fulfill({
    headers: { 'access-control-allow-origin': '*' },
    json: r.request().url().includes('/search') ? { results: [{ type: 'relation', id: 77, name: 'Grand tour essai', ref: 'GR 999', group: 'NAT' }] }
      : { id: 77, type: 'relation', name: 'Grand tour essai', ref: 'GR 999', route: { route_type: 'route', length: 100_000, start: 0, main: [{ route_type: 'linear', length: 100_000, start: 0, ways: [{ geometry: { type: 'LineString', coordinates: Array.from({ length: 201 }, (_, i) => [x + i * 712, y]) } }] }] } },
  }));
  const champ = page.getByRole('searchbox', { name: 'Nom d’une randonnée' });
  await champ.fill('Grand tour essai');
  await champ.press('Enter');
  // Les résultats passent avant « Importer » et se voient sans faire défiler ; le clavier du téléphone se ferme.
  const resultat = page.getByRole('button', { name: /Grand tour essai/ }).first();
  await expect(resultat).toBeInViewport({ ratio: 1 });
  expect((await resultat.boundingBox())!.y).toBeLessThan((await page.getByText('Importer', { exact: true }).boundingBox())!.y);
  await expect(champ).not.toBeFocused();
  await resultat.click();
  await page.getByText('Vous en avez déjà marché une partie ?').click();
  await page.getByLabel('Marché du km').fill('0');
  await page.getByLabel('jusqu’au km').fill('30');
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(page.getByText(/Déjà marché : 30 km sur \d+/)).toBeVisible();
  await photo(page, 'gr-fiche');
  await page.reload();
  const mes = page.getByRole('region', { name: 'Mes GR en plusieurs fois' });
  await expect(mes).toContainText('30 km sur');
  await photo(page, 'gr-accueil');
  await mes.getByRole('button', { name: 'Préparer la suite' }).click();
  await expect(page.getByLabel('Du km', { exact: true })).toHaveValue('30.0');
});

test.describe('boussole', () => {
  test.use({ hasTouch: true });
  test('la carte et le panorama tournent avec le téléphone', async ({ page, context }) => {
    // Android : 270 regarde l'est.
    const tourner = (alpha: number) => page.evaluate((a) => { for (let i = 0; i < 40; i++) window.dispatchEvent(new DeviceOrientationEvent('deviceorientationabsolute', { absolute: true, alpha: a, beta: 20, gamma: 0 })); }, alpha);
    await context.grantPermissions(['geolocation', 'accelerometer', 'gyroscope', 'magnetometer']);
    await context.setGeolocation({ longitude: 6.81, latitude: 45.4, accuracy: 8 });
    await importer(page, 'a.json', partage({ ligne: droite, lieux: [] }));
    await page.getByRole('button', { name: 'En rando', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Tourner la carte avec moi' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Me situer' }).click();
    await page.getByRole('button', { name: 'Tourner la carte avec moi' }).click();
    const carte = page.locator('.carte.orientee');
    await expect(carte).toBeVisible();
    await tourner(270);
    await expect.poll(() => carte.evaluate((e) => Math.round(parseFloat(getComputedStyle(e).rotate)))).toBe(-90);
    const zone = (await page.locator('.zone').boundingBox())!;
    const cadre = (await carte.boundingBox())!;
    expect(cadre.x + cadre.width / 2).toBeCloseTo(zone.x + zone.width / 2, 0);
    expect(cadre.width).toBeGreaterThan(Math.hypot(zone.width, zone.height));
    await page.waitForTimeout(600);
    await photo(page, 'boussole');
    await page.getByRole('button', { name: 'Agrandir la carte' }).click();
    await page.getByRole('button', { name: 'Remettre le nord en haut' }).first().click();
    await expect(page.locator('.carte.orientee')).toHaveCount(0);
    await expect(page.locator('.carte')).toHaveCSS('rotate', 'none');
    await expect.poll(async () => (await page.locator('.carte').boundingBox())!.width).toBe(zone.width);
  });
  test('sans boussole, la carte revient au nord et le dit', async ({ page, context }) => {
    await context.grantPermissions(['geolocation', 'accelerometer', 'gyroscope', 'magnetometer']);
    await context.setGeolocation({ longitude: 6.81, latitude: 45.4, accuracy: 8 });
    await importer(page, 'a.json', partage({ ligne: droite }));
    await page.getByRole('button', { name: 'En rando', exact: true }).click();
    await page.getByRole('button', { name: 'Me situer' }).click();
    await page.getByRole('button', { name: 'Tourner la carte avec moi' }).click();
    await expect(page.getByText('La boussole ne répond pas sur ce téléphone.')).toBeVisible({ timeout: 6000 });
    await expect(page.locator('.carte.orientee')).toHaveCount(0);
  });
});

test('alertes du jour lues, puis gardées sans réseau ; parkings et alpages du parcours', async ({ page, context }) => {
  const maintenant = Date.now();
  const [de, a] = [maintenant - 3_600_000, maintenant + 30 * 3_600_000].map((t) => new Date(t).toISOString());
  const cors = { 'access-control-allow-origin': '*' };
  await context.route((u) => u.hostname === 'raw.githubusercontent.com', (r) => r.fulfill({ headers: cors, json: {
    format: 'bulletins', version: 1, vigilance: { emis: de, periodes: [{ de, a, departements: { 73: [['3', 3, [[de, a, 3]]]] } }] },
    avalanche: { 10: { nom: 'Vanoise', emis: de, fin: a, risque: 3, bas: 2, haut: 3, altitude: 2200, resume: 'Plaques ventées en versant nord.', suite: { jour: '2027-01-02', risque: 2 } } },
  } }));
  await context.route((u) => u.hostname === 'data.geopf.fr' && u.search.includes('RPG.LATEST'), (r) => r.fulfill({ headers: cors, json: { features: [{ properties: { num_ilot: '1', num_parcel: '1' }, geometry: { type: 'MultiPolygon', coordinates: [[[[6.805, 45.39], [6.815, 45.39], [6.815, 45.42], [6.805, 45.42], [6.805, 45.39]]]] } }] } }));
  await context.route((u) => u.hostname.includes('overpass'), (r) => r.fulfill({ headers: cors, json: { elements: /parking/.test(decodeURIComponent(r.request().postData() ?? r.request().url()))
    ? [{ type: 'node', id: 5, lat: 45.4005, lon: 6.8005, tags: { amenity: 'parking', name: 'Parking du Pont', capacity: '40', fee: 'no' } }] : [] } }));
  await importer(page, 'a.json', partage({}));
  const alertes = page.locator('#prep-alertes');
  await expect(alertes.locator('summary').first()).toContainText('🟠 orages');
  await pretHorsLigne(page);
  await expect(page.getByText('Parking du Pont')).toHaveCount(1, { timeout: 20_000 });
  await expect(page.getByText(/Troupeaux et chiens \(/)).toHaveCount(1, { timeout: 20_000 });
  await context.setOffline(true);
  await page.reload();
  // « Prêt à partir ? » mène à l'alerte, sans pousser l'en-tête hors de l'écran.
  await page.getByText(/^Prêt à partir/).click();
  await page.getByRole('button', { name: 'Voir les alertes : Vigilance météo' }).click();
  await expect(alertes.getByText('Savoie : 🟠 orages (orange)')).toBeInViewport();
  await expect(page.getByRole('button', { name: 'En rando', exact: true })).toBeInViewport();
  await photo(page, 'alertes');
});

test('relief et pentes gardés s’affichent sans réseau ; leurs trous sont signalés', async ({ page, context }) => {
  const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
  await context.route((u) => u.hostname === 'data.geopf.fr' && /GetTile/i.test(u.search), (r) => r.fulfill({ contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: image }));
  await importer(page, 'a.json', partage({ ligne: [[6.8, 45.4], [6.803, 45.402]] }));
  await page.locator('#prep-cartes').evaluate((b) => (b.closest('details') ?? b.querySelector('details'))!.setAttribute('open', ''));
  await page.getByRole('button', { name: 'Télécharger Pentes IGN' }).click();
  await expect(page.getByRole('button', { name: 'Supprimer Pentes IGN' })).toBeVisible({ timeout: 15_000 });
  // Coupé pour de bon : seules les images gardées peuvent s'afficher.
  await context.route((u) => u.hostname === 'data.geopf.fr', (r) => r.abort());
  await page.getByRole('button', { name: 'Calques', exact: true }).click();
  await page.getByRole('checkbox', { name: /Pentes IGN/ }).check();
  await expect(page.locator('.leaflet-tile[src^="blob:"]').first()).toBeAttached();
  await page.getByRole('checkbox', { name: /Relief LiDAR/ }).check();
  await expect(page.getByText(/⚠ (Relief incomplet|Pentes IGN incomplètes) ici/)).toBeVisible();
  await page.getByRole('checkbox', { name: /Relief LiDAR/ }).uncheck();
  await page.getByRole('checkbox', { name: /Pentes IGN/ }).uncheck();
  await expect(page.getByText(/incompl.tes? ici/)).toHaveCount(0);
});

test('deux GPX choisis ensemble se réunissent en une rando', async ({ page }) => {
  const jour = (nom: string, de: number) => ({ name: `${nom}.gpx`, mimeType: 'application/gpx+xml', buffer: Buffer.from(`<gpx><trk><trkseg>${[0, 1, 2, 3, 4, 5].map((i) => `<trkpt lat="45" lon="${6 + (de + i) / 100}"/>`).join('')}</trkseg></trk></gpx>`) });
  await page.locator('input[accept*=".gpx"]').setInputFiles([jour('jour 2', 7), jour('jour 1', 0)]);
  await page.getByRole('button', { name: 'Réunir 2 tracés' }).click();
  await expect(page.getByText(/2 tracés réunis.*ligne droite de 1,6 km après « jour 1 »/)).toBeVisible();
  await expect(page.getByText('9,4 km', { exact: true })).toBeVisible();
});

test('un fichier envoyé par « Partager » s’ouvre dans l’appli, une seule fois, même sans réseau', async ({ page, context }) => {
  await pretHorsLigne(page);
  await context.setOffline(true);
  // Ce qu'Android envoie à l'adresse « share_target » de manifest.json.
  const arrivee = await page.evaluate(async () => {
    const manifeste = await (await fetch('./manifest.json')).json();
    const { action, method, params } = manifeste.share_target;
    const envoi = new FormData();
    envoi.append(params.files[0].name, new File(['<kml xmlns="http://www.opengis.net/kml/2.2"><Placemark><name>Été au lac</name><LineString><coordinates>6,45 6.02,45</coordinates></LineString></Placemark></kml>'], 'été.kml'));
    return (await fetch(action, { method, body: envoi, redirect: 'manual' })).type;
  });
  expect(arrivee).toBe('opaqueredirect');
  await page.goto('/?recu');
  await expect(page.getByRole('heading', { name: 'Été au lac' })).toBeVisible();
  expect(new URL(page.url()).search).toBe('');
  await page.reload();
  await expect(page.getByText('Aucune rando préparée.')).toBeVisible();
  // Rien n'est arrivé : c'est dit.
  await page.goto('/?recu');
  await expect(page.getByText(/Aucun fichier reçu/)).toBeVisible();
});

test('en marche : chemin parcouru dessiné, puis direction du tracé quand on s’en écarte', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ longitude: 6.8, latitude: 45.4, accuracy: 5 });
  await importer(page, 'a.json', partage({ ligne: Array.from({ length: 41 }, (_, i) => [6.8 + i * 0.001, 45.4]) }));
  await page.getByRole('button', { name: 'En rando', exact: true }).click();
  const pas = page.locator('path[stroke="#14213d"]');
  await expect(pas).toHaveCount(0);
  await page.getByRole('button', { name: 'Me situer' }).click();
  const aller = async (longitude: number, latitude: number) => {
    await context.setGeolocation({ longitude, latitude, accuracy: 5 });
    await page.waitForTimeout(200);
  };
  for (let i = 1; i <= 4; i++) await aller(6.8 + i * 0.001, 45.4);
  await expect(pas).toHaveCount(1);
  for (let i = 1; i <= 4; i++) await aller(6.804, 45.4 - i * 0.0005);
  await expect(page.getByRole('alert').filter({ hasText: /Hors du tracé : \d+ m, au nord/ })).toBeVisible();
  await expect(page.locator('path[stroke="#a32015"]')).toHaveCount(1);
  if (process.env.PHOTOS) await page.screenshot({ path: `${process.env.PHOTOS}/n-hors.png` });
  // Rouverte, l'appli retrouve le chemin parcouru.
  await page.reload();
  await expect(pas).toHaveCount(1);
});

test('le profil se glisse, la carte se mesure, la rando se renomme et se range, puis tout s’affiche ensemble', async ({ page }) => {
  const d = (i: number) => new Date(Date.parse('2025-07-10T08:00:00Z') + i * 60_000).toISOString();
  const trace = `<gpx><trk><trkseg>${Array.from({ length: 41 }, (_, i) => `<trkpt lat="45.4" lon="${6.8 + i * 0.0005}"><ele>${1000 + (i < 20 ? i * 10 : 200)}</ele><time>${d(i)}</time></trkpt>`).join('')}</trkseg></trk></gpx>`;
  await importer(page, 'Lac.gpx', trace);
  await page.getByRole('checkbox', { name: /déjà marchée, le 10 juillet 2025/ }).check();
  await page.getByRole('button', { name: 'Ajouter à mes randos' }).click();
  const profil = page.getByRole('slider', { name: 'Point du profil' });
  await expect(profil).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('path[stroke="#14213d"]')).toHaveCount(1); // la trace importée, déjà sur la carte
  const cadre = (await profil.boundingBox())!;
  await page.mouse.move(cadre.x + cadre.width * 0.1, cadre.y + 40);
  await page.mouse.down();
  await page.mouse.move(cadre.x + cadre.width * 0.25, cadre.y + 40);
  await page.mouse.up();
  await expect(page.getByText(/Km 0,4 : 1100 m, monte à 2\d %/)).toBeVisible();
  await expect(page.locator('path[fill="#14213d"]')).toHaveCount(1);
  if (process.env.PHOTOS) await page.screenshot({ path: `${process.env.PHOTOS}/n-profil.png` });
  await page.getByRole('button', { name: 'Mesurer sur la carte' }).click();
  await page.locator('.carte').click({ position: { x: 120, y: 120 } });
  await page.locator('.carte').click({ position: { x: 240, y: 150 } });
  await expect(page.getByText(/Du point précédent : \d+ m, à l’est/)).toBeVisible();
  if (process.env.PHOTOS) await page.screenshot({ path: `${process.env.PHOTOS}/n-mesure.png` });
  await page.locator('.avisfond').getByRole('button', { name: 'Fermer' }).click();
  await page.getByRole('button', { name: 'Renommer ou ranger' }).click();
  await page.getByLabel('Nom de la rando').fill('Tour du lac');
  await page.getByRole('button', { name: 'Avec enfants' }).click();
  await expect(page.getByRole('button', { name: 'Avec enfants' })).toHaveAttribute('aria-pressed', 'true');
  if (process.env.PHOTOS) await page.screenshot({ path: `${process.env.PHOTOS}/n-ranger.png` });
  await page.getByRole('button', { name: 'Renommer', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Tour du lac' })).toBeVisible();
  await page.getByRole('button', { name: '← Mes randos' }).click();
  await importer(page, 'a.json', partage({ nom: 'Autre' }));
  await expect(page.getByRole('heading', { name: 'Autre' })).toBeVisible();
  await page.getByRole('button', { name: '← Mes randos' }).click();
  await page.getByRole('button', { name: 'Voir sur la carte' }).click();
  await expect(page.locator('path[stroke="#1f5c45"]')).toHaveCount(1);
  await expect(page.locator('path[stroke="#55655d"]')).toHaveCount(1);
  if (process.env.PHOTOS) await page.screenshot({ path: `${process.env.PHOTOS}/n-ensemble.png` });
  await page.getByRole('group', { name: 'Montrer' }).getByRole('button', { name: 'Faite' }).click();
  await expect(page.locator('.randos li')).toHaveCount(1);
  await expect(page.locator('path[stroke="#55655d"]')).toHaveCount(0);
  await page.getByText('Mes randos en chiffres').click();
  await expect(page.locator('.bilan')).toContainText('2025');
});

test('une boucle proposée se montre, s’ouvre, puis on revient à la liste', async ({ page, context }) => {
  const [dx, dy] = [500 / 78_700, 500 / 111_195];
  const p = (i: number, j: number) => [6.8 + i * dx, 45.4 + j * dy, 1000 + 20 * Math.abs(i)];
  const troncons: object[] = [];
  const ajouter = (a: number[], b: number[]) => troncons.push({ properties: { cleabs: `t${troncons.length}`, nature: 'Sentier', importance: '6' }, geometry: { type: 'LineString', coordinates: [a, b] } });
  for (let i = -10; i <= 10; i++) for (let j = -10; j <= 10; j++) {
    if (i < 10) ajouter(p(i, j), p(i + 1, j));
    if (j < 10) ajouter(p(i, j), p(i, j + 1));
  }
  await context.route((u) => u.hostname === 'data.geopf.fr' && u.search.includes('troncon_de_route'), (r) => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { features: troncons } }));
  await page.goto('/');
  await page.getByRole('button', { name: /^Boucle/ }).click();
  await page.getByRole('region', { name: 'Proposer une boucle' }).getByRole('searchbox').fill('45.4, 6.8');
  await page.getByRole('region', { name: 'Proposer une boucle' }).getByRole('button', { name: 'Aller' }).click();
  const propositions = page.locator('.boucles .randos li');
  await expect(propositions).toHaveCount(3);
  await expect(page.locator('path[stroke="#6b21a8"]')).toHaveCount(1);
  await propositions.first().scrollIntoViewIfNeeded();
  await photo(page, 'boucles');
  await propositions.first().getByRole('button').click();
  await expect(page.getByRole('button', { name: 'Créer ma rando' })).toBeVisible();
  await expect(page.locator('path[stroke="#6b21a8"]')).toHaveCount(0);
  await page.getByRole('button', { name: /^←/ }).first().click();
  await expect(propositions).toHaveCount(3);
});

test('des coordonnées collées se trouvent sur la carte, sans réseau', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await importer(page, 'a.json', partage({}));
  await page.getByRole('button', { name: 'Chercher un lieu sur la carte' }).click();
  await page.locator('.recherche').getByRole('searchbox').fill('45°24\'0"N 6°48\'0"E');
  await photo(page, 'recherche');
  await page.locator('.recherche').getByRole('button', { name: 'Aller' }).click();
  await expect(page.locator('.recherche')).toHaveCount(0);
  await expect(page.locator('path[fill="#6b21a8"]')).toHaveCount(1);
});

test('une rando retirée revient de la corbeille', async ({ page }) => {
  await importer(page, 'a.json', partage({ nom: 'À garder' }));
  page.on('dialog', (d) => void d.accept());
  await page.locator('#prep-fichiers > summary').click();
  await page.getByRole('button', { name: 'Retirer', exact: true }).click();
  await expect(page.getByText('« À garder » est dans la corbeille.')).toBeVisible();
  await photo(page, 'corbeille');
  await page.reload();
  await page.getByText('Corbeille (1)').click();
  await page.getByRole('button', { name: 'Reprendre', exact: true }).click();
  await expect(page.locator('.randos li')).toHaveCount(1);
  await expect(page.getByText('Corbeille (1)')).toHaveCount(0);
});

test('météo heure par heure et rivières, là où l’on sera', async ({ page, context }) => {
  const cors = { 'access-control-allow-origin': '*' };
  const jour = new Date();
  const date = (n: number) => { const d = new Date(jour); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const deuxJours = <T,>(f: (h: number) => T) => Array.from({ length: 48 }, (_, i) => f(i % 24));
  const reponse = {
    daily: { time: [date(0), date(1)], weather_code: [63, 1], temperature_2m_max: [9, 9], temperature_2m_min: [-2, 2], precipitation_sum: [6, 0], precipitation_probability_max: [80, 0], wind_gusts_10m_max: [45, 20], snowfall_sum: [0, 0], apparent_temperature_min: [-9, 0], uv_index_max: [7, 5] },
    hourly: {
      time: Array.from({ length: 48 }, (_, i) => `${date(Math.floor(i / 24))}T${String(i % 24).padStart(2, '0')}:00`),
      weather_code: deuxJours((h) => (h > 9 && h < 12 ? 63 : 2)), temperature_2m: deuxJours((h) => 2 + h / 3), precipitation: deuxJours((h) => (h > 9 && h < 12 ? 3 : 0)), wind_gusts_10m: deuxJours((h) => 20 + h),
      apparent_temperature: deuxJours((h) => h / 3 - 3), snowfall: deuxJours(() => 0), precipitation_probability: deuxJours((h) => (h > 9 && h < 12 ? 80 : 5)), uv_index: deuxJours(() => 3), freezing_level_height: deuxJours(() => 2350),
    },
  };
  await context.route((u) => u.hostname === 'api.open-meteo.com', (r) => r.fulfill({ headers: cors, json: new URL(r.request().url()).searchParams.get('latitude')!.split(',').map(() => reponse) }));
  await context.route((u) => u.hostname === 'hubeau.eaufrance.fr', (r) => r.fulfill({ headers: cors, json: { data: r.request().url().includes('stations')
    ? [{ code_station: 'W1', libelle_station: 'L’Isère à Val-d’Isère - EDF', libelle_cours_eau: 'L’Isère', longitude_station: 6.81, latitude_station: 45.41 }]
    : [{ date_obs: new Date(Date.now() - 3_600_000).toISOString(), resultat_obs: 2100 }, { date_obs: new Date(Date.now() - 25 * 3_600_000).toISOString(), resultat_obs: 1400 }] } }));
  await importer(page, 'a.json', partage({ depart: date(0), heureDepart: '08:00', ligne: Array.from({ length: 151 }, (_, i) => [6.8 + i * 0.001, 45.4]) }));
  await page.locator('#prep-chemin > summary').click();
  await expect(page.getByText('2,1 m³/s, monte, + 50 % en 24 h', { exact: false })).toBeVisible();
  await photo(page, 'rivieres');
  await page.getByRole('button', { name: 'Actualiser les données' }).click();
  await page.locator('#prep-etapes > summary').click();
  await expect(page.getByText(/🌧️ Pluie de 9 h à 11 h : vous serez du km/)).toBeVisible();
  await expect(page.getByText(/il gèle au-dessus de 2.400 m/)).toBeVisible();
  await page.getByText('Météo heure par heure').click();
  await expect(page.locator('.heures tbody tr').first()).toContainText('8 h');
  await page.locator('.heures table').scrollIntoViewIfNeeded();
  await photo(page, 'heures');
});

test.describe('écran fin', () => {
  test.use({ deviceScaleFactor: 3 });
  const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
  const largeur = (page: Page, couche: string) => page.locator(`.leaflet-tile[src*="${couche}"]`).first().evaluate((e) => (e as HTMLElement).style.width);

  test('photos et relief à la finesse du téléphone en préparant, légers en marche', async ({ page, context }) => {
    await context.route((u) => u.hostname === 'data.geopf.fr' && /GetTile/i.test(u.search), (r) => r.fulfill({ contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: image }));
    await importer(page, 'a.json', partage({}));
    await page.getByRole('button', { name: 'Calques', exact: true }).click();
    await page.getByRole('radio', { name: /Photos aériennes/ }).check();
    await page.getByRole('checkbox', { name: /Relief LiDAR/ }).check();
    await expect.poll(() => largeur(page, 'ORTHOPHOTOS')).toBe('128px');
    await expect.poll(() => largeur(page, 'LIDAR')).toBe('128px');
    await page.getByRole('button', { name: 'En rando', exact: true }).click();
    await expect.poll(() => largeur(page, 'ORTHOPHOTOS')).toBe('256px');
    await expect.poll(() => largeur(page, 'LIDAR')).toBe('256px');
  });

  test('le relief très fin gardé s’affiche sans réseau ; au bord, l’image d’avant est agrandie', async ({ page, context }) => {
    await context.route((u) => u.hostname === 'data.geopf.fr' && /GetTile/i.test(u.search), (r) => r.fulfill({ contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: image }));
    await importer(page, 'a.json', partage({ ligne: [[6.8, 45.4], [6.803, 45.402]] }));
    await page.locator('#prep-cartes').evaluate((b) => (b.closest('details') ?? b.querySelector('details'))!.setAttribute('open', ''));
    for (const nom of ['Relief LiDAR', 'Relief LiDAR très fin']) {
      await page.getByRole('button', { name: `Télécharger ${nom}`, exact: true }).click();
      await expect(page.getByRole('button', { name: `Supprimer ${nom}`, exact: true })).toBeVisible({ timeout: 15_000 });
    }
    await context.route((u) => u.hostname === 'data.geopf.fr', (r) => r.abort());
    await context.setOffline(true);
    await page.getByRole('button', { name: 'Calques', exact: true }).click();
    await page.getByRole('checkbox', { name: /Relief LiDAR/ }).check();
    // 17 : le plus fin des niveaux gardés. Les images gardées font 1 point ; une image agrandie, 256.
    const cotes = () => page.locator('.calque-relief .leaflet-tile[src^="blob:"]').evaluateAll((t) => t.map((e) => (e as HTMLImageElement).naturalWidth));
    await expect.poll(cotes).toContain(1);
    await page.getByRole('button', { name: 'Fermer', exact: true }).first().click();
    // À plus de 200 m du tracé, l'image très fine n'est pas gardée.
    for (let i = 0; i < 2; i++) {
      await page.mouse.move(200, 180);
      await page.mouse.down();
      await page.mouse.move(200, 380, { steps: 5 });
      await page.mouse.up();
    }
    await expect.poll(cotes).toContain(256);
    await expect(page.getByText(/Relief incomplet/)).toHaveCount(0);
  });
});

test('étapes dans l’agenda, position en QR code et signal de détresse', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 45.4, longitude: 6.8, accuracy: 5 });
  await importer(page, 'a.json', partage({}));
  const photo = async (nom: string) => { if (process.env.PHOTOS) await page.screenshot({ path: `${process.env.PHOTOS}/${nom}.png` }); };
  const ouvrir = async (id: string) => { await page.locator(`#${id} > summary`).click(); await page.locator(`#${id}`).scrollIntoViewIfNeeded(); };
  await ouvrir('prep-etapes');
  const [agenda] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Ajouter les étapes à mon agenda' }).click()]);
  expect(agenda.suggestedFilename()).toMatch(/\.ics$/);
  await photo('p-etapes');
  await page.getByRole('button', { name: 'En rando', exact: true }).click();
  await page.getByRole('button', { name: 'Me situer' }).click();
  await page.locator('details.secours > summary').first().click();
  await page.getByRole('button', { name: 'Position en QR code' }).click();
  await page.getByRole('img', { name: 'QR code de la position' }).scrollIntoViewIfNeeded();
  await photo('p-secours');
  await page.getByRole('button', { name: 'Signal lumineux et sonore' }).click();
  await expect(page.getByRole('dialog', { name: 'Signal de détresse' })).toBeVisible();
  await photo('p-signal');
  await page.getByRole('button', { name: 'Arrêter le signal' }).click();
  await page.evaluate(() => document.querySelector('.panneau')!.scrollTo(0, 0));
  await photo('p-marche');
  expect(await page.evaluate(() => document.querySelector('.panneau')!.scrollWidth - document.querySelector('.panneau')!.clientWidth)).toBeLessThanOrEqual(0);
});

test('un tronçon fermé, touché sur la carte, se contourne ; route, argent et plan B se lisent', async ({ page, context }) => {
  const troncon = (id: string, points: number[][], plus: object = {}) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: points.map(([x, y]) => [x, y, 1000]) }, properties: { cleabs: id, nature: 'Sentier', importance: '6', ...plus } });
  await context.route((u) => u.hostname === 'data.geopf.fr' && u.pathname.includes('wfs'), (r) => {
    const u = decodeURIComponent(r.request().url());
    const features = !u.includes('troncon_de_route') ? []
      : u.includes('periode_de_fermeture IS NOT NULL') || u.includes('periode_de_fermeture+IS+NOT+NULL') ? [troncon('h', [[6.801, 45.4], [6.79, 45.4]], { cpx_numero: 'D902', periode_de_fermeture: '[{"cycle": "Hiver"}]' })]
        : [troncon('a', [[6.8, 45.4], [6.81, 45.4]]), troncon('b', [[6.81, 45.4], [6.84, 45.4]]), troncon('c', [[6.84, 45.4], [6.88, 45.4]]), troncon('d', [[6.81, 45.4], [6.81, 45.405], [6.84, 45.405], [6.84, 45.4]])];
    return r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { type: 'FeatureCollection', features } });
  });
  await importer(page, 'a.json', partage({
    ligne: droite, depart: '2027-01-10', nuits: ['g'], services: [{ id: 'n1', type: 'distributeur', nom: 'La Poste', position: [6.802, 45.4], d: 150, ecart: 20 }],
    pois: [{ id: 'g', nom: 'Refuge du Test', type: 'refuge', detail: 'refuge gardé', position: [6.85, 45.4], d: 3900, ecart: 0 }],
  }));
  await expect(page.locator('#prep-vigilance')).toContainText('Routes fermées une partie de l’année', { timeout: 20_000 });
  const ouvrir = (cible: string) => page.locator(cible).evaluate((e) => { for (let p = e.closest('details'); p; p = p.parentElement!.closest('details')) p.open = true; e.querySelectorAll('details').forEach((d) => { d.open = true; }); e.scrollIntoView(); });
  await ouvrir('#prep-argent');
  await expect(page.locator('#prep-argent')).toContainText('La Poste');
  await ouvrir('#prep-vigilance');
  await photo(page, 'vigilance');
  await page.getByRole('button', { name: /Un tronçon est fermé/ }).click();
  await page.locator('.carte').first().scrollIntoViewIfNeeded();
  const zone = (await page.locator('.carte').first().boundingBox())!;
  // Le parcours entier est cadré : son premier quart est entre 6,81 et 6,84.
  await page.mouse.click(zone.x + zone.width * 0.33, zone.y + zone.height / 2);
  await expect(page.locator('#prep-vigilance')).toContainText('quitter le parcours', { timeout: 10_000 });
  await photo(page, 'contourner');
  await page.getByRole('button', { name: 'Voir sur la carte et en faire une rando' }).click();
  await expect(page.getByRole('button', { name: 'Créer ma rando' })).toBeVisible();
  await expect(page.getByText('contournement').first()).toBeVisible();
});

test('sentiers balisés : gardés sur le téléphone, dessinés et nommés sans réseau', async ({ page, context }) => {
  const gr = { type: 'relation', id: 1, tags: { ref: 'GR 5', name: 'GR 5', network: 'nwn', 'osmc:symbol': 'red:white:red_lower' }, members: [{ type: 'way', ref: 2 }] };
  const voie = { type: 'way', id: 2, geometry: [{ lon: 6.8, lat: 45.401 }, { lon: 6.9, lat: 45.401 }] };
  await context.route((u) => u.hostname.includes('overpass'), (r) => {
    const demande = decodeURIComponent(r.request().url() + (r.request().postData() ?? ''));
    return r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { elements: demande.includes('type=route') ? [gr, voie] : [] } });
  });
  await importer(page, 'a.json', partage({ ligne: droite }));
  await page.locator('#prep-cartes > summary').click();
  await expect(page.locator('#prep-cartes')).toContainText('Sentiers balisés (GR, PR) à moins de 2 km du tracé : ✓ sur le téléphone', { timeout: 20_000 });
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Calques' }).click();
  await page.getByRole('checkbox', { name: /Sentiers balisés/ }).check();
  await page.getByRole('button', { name: 'Fermer' }).click();
  await page.getByRole('button', { name: 'En rando', exact: true }).click();
  await expect(page.locator('.leaflet-balises-pane canvas')).toBeVisible();
  // Le sentier passe 111 m au nord du tracé : on le cherche du doigt, de bas en haut.
  const trace = (await page.locator('path[stroke="#b4235a"]').first().boundingBox())!;
  const bulle = page.locator('.leaflet-popup');
  await expect(async () => {
    for (let dy = 2; dy < 40 && !(await bulle.count()); dy += 4) await page.mouse.click(trace.x + trace.width / 2, trace.y - dy);
    await expect(bulle).toContainText('GR 5', { timeout: 500 });
  }).toPass({ timeout: 10_000 });
  await expect(bulle).toContainText('Balisage : trait blanc et rouge');
  await photo(page, 'balises');
  // Une mesure en cours garde ses appuis.
  await page.locator('.leaflet-popup-close-button').click();
  await page.getByRole('button', { name: 'Mesurer sur la carte' }).click();
  for (let dy = 2; dy < 40; dy += 8) await page.mouse.click(trace.x + trace.width / 2, trace.y - dy);
  await expect(bulle).toHaveCount(0);
});

test('petit téléphone : les calques se choisissent aussi en rando', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await importer(page, 'a.json', partage({}));
  await page.getByRole('button', { name: 'En rando', exact: true }).click();
  await page.getByRole('button', { name: 'Calques' }).click();
  expect((await page.getByRole('dialog', { name: 'Calques de la carte' }).boundingBox())!.height).toBeGreaterThan(300);
  await page.getByRole('radio', { name: /OpenHikingMap/ }).click(); // rien ne le recouvre
  await page.getByRole('button', { name: 'Fermer' }).click();
});

test('plein soleil : l’appli passe en noir sur blanc, et s’en souvient', async ({ page }) => {
  await importer(page, 'a.json', partage({}));
  await page.getByRole('button', { name: 'En rando', exact: true }).click();
  await page.getByRole('button', { name: '☀ Plein soleil' }).click();
  await expect(page.locator('.appli.soleil')).toBeVisible();
  await photo(page, 'plein-soleil');
  await page.reload();
  await expect(page.locator('.appli.soleil')).toBeVisible();
});
