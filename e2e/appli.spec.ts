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
  await page.getByRole('button', { name: 'Démarrer le GPS' }).click();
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
  await page.getByRole('button', { name: 'Démarrer le GPS' }).click();
  for (let i = 1; i <= 12; i++) {
    await context.setGeolocation({ longitude: 6.8 + i * 0.001, latitude: 45.4, accuracy: 8 });
    await page.waitForTimeout(150);
  }
  page.on('dialog', (d) => void d.accept()); // quitter la marche arrête le GPS
  await page.getByRole('button', { name: /C’est fait/ }).click();
  await expect(page.getByRole('region', { name: 'Proche prévenu' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Préparer', exact: true }).click();
  await page.getByRole('button', { name: '← Mes randos' }).click();
  await page.getByText('Mes randos en chiffres').click();
  await expect(page.locator('.bilan')).toContainText(/1 rando, 1 jour/);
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
