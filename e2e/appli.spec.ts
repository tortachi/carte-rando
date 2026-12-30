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

test('quitter la marche prévient que le GPS s’arrête', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 45.4, longitude: 6.8 });
  await importer(page, 'a.json', partage({}));
  await page.getByRole('button', { name: 'En rando', exact: true }).click();
  await page.getByRole('button', { name: 'Démarrer le GPS' }).click();
  page.once('dialog', (d) => void d.dismiss());
  await page.getByRole('button', { name: 'Préparer', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Arrêter le GPS' })).toBeVisible();
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Préparer', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Essai' })).toBeVisible();
});
