import { deflateRawSync, gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { Illisible, lireFichierTrace } from '../src/lib/formats';

const lire = (nom: string, ...contenu: (string | Uint8Array)[]) => {
  const octets = new Uint8Array(Buffer.concat(contenu.map((c) => Buffer.from(c))));
  // Le File de jsdom n'a pas toujours arrayBuffer().
  return lireFichierTrace({ name: nom, arrayBuffer: async () => octets.buffer } as unknown as File);
};
const gpx = (lon: number) => `<?xml version="1.0"?><gpx><trk><trkseg><trkpt lat="45" lon="${lon}"/><trkpt lat="45" lon="${lon + 0.01}"/></trkseg></trk></gpx>`;
const kml = (dedans: string) => `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2"><Document>${dedans}</Document></kml>`;
const LIGNE = kml('<Placemark><name>Tour</name><LineString><coordinates>\n 6,45,1000 6.01,45,1100\n</coordinates></LineString></Placemark><Placemark><name>Cabane</name><Point><coordinates>6.005,45,0</coordinates></Point></Placemark>');

/** ZIP minimal : fichiers, puis table, puis fin. */
function zip(fichiers: Record<string, string>, compresse = true): Buffer {
  const [corps, table]: Buffer[][] = [[], []];
  let debut = 0;
  for (const [nom, texte] of Object.entries(fichiers)) {
    const donnees = compresse ? deflateRawSync(texte) : Buffer.from(texte);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50); local.writeUInt16LE(nom.length, 26);
    const entree = Buffer.alloc(46);
    entree.writeUInt32LE(0x02014b50); entree.writeUInt16LE(compresse ? 8 : 0, 10); entree.writeUInt32LE(donnees.length, 20);
    entree.writeUInt16LE(nom.length, 28); entree.writeUInt32LE(debut, 42);
    corps!.push(local, Buffer.from(nom), donnees);
    table!.push(entree, Buffer.from(nom));
    debut += 30 + nom.length + donnees.length;
  }
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50); fin.writeUInt16LE(Object.keys(fichiers).length, 10); fin.writeUInt32LE(debut, 16);
  return Buffer.concat([...corps!, ...table!, fin]);
}

/** FIT minimal : un modèle « enregistrement » (heure, latitude, longitude, altitude), puis les points ; un champ tiers à sauter. */
function fit(points: [lon: number, lat: number, alt: number][], gros = false): Buffer {
  const u32 = (n: number) => { const b = Buffer.alloc(4); if (gros) b.writeInt32BE(n | 0); else b.writeInt32LE(n | 0); return b; };
  const u16 = (n: number) => { const b = Buffer.alloc(2); if (gros) b.writeUInt16BE(n); else b.writeUInt16LE(n); return b; };
  const demi = (x: number) => Math.round((x * 2 ** 31) / 180);
  const modele = Buffer.concat([Buffer.from([0x60, 0, gros ? 1 : 0]), u16(20), Buffer.from([4, 253, 4, 0x86, 0, 4, 0x85, 1, 4, 0x85, 2, 2, 0x84, 1, 0, 3, 0])]);
  const corps = Buffer.concat([modele, ...points.map(([lon, lat, alt], i) => Buffer.concat([Buffer.from([0]), u32(1_000_000_000 + i), u32(lat === 999 ? 0x7fffffff : demi(lat)), u32(demi(lon)), u16((alt + 500) * 5), Buffer.from([1, 2, 3])]))]);
  const entete = Buffer.alloc(12);
  entete.writeUInt8(12); entete.writeUInt32LE(corps.length, 4); entete.write('.FIT', 8);
  return Buffer.concat([entete, corps]);
}

describe('KML et KMZ', () => {
  it('lit la ligne, ses altitudes et les points', async () => {
    const t = await lire('a.kml', LIGNE);
    expect(t).toMatchObject({ nom: 'Tour', morceaux: [[[6, 45], [6.01, 45]]], altitudes: [1000, 1100], points: [{ position: [6.005, 45], note: 'Cabane' }] });
  });
  it('lit une trace enregistrée (gx:Track)', async () => {
    const t = await lire('a.kml', kml('<Placemark><gx:Track><when>2026-07-01T08:00:00Z</when><gx:coord>6 45 900</gx:coord><gx:coord>6.01 45 950</gx:coord></gx:Track></Placemark>'));
    expect(t.altitudes).toEqual([900, 950]);
    expect(t.troncons![0]!.debut).toBe(Date.parse('2026-07-01T08:00:00Z'));
  });
  it('explique un KML qui n’est qu’un lien', async () => {
    await expect(lire('a.kml', kml('<NetworkLink><Link><href>https://x</href></Link></NetworkLink>'))).rejects.toThrow(Illisible);
  });
  it('ouvre un KMZ, compressé ou non, et lui donne son nom de fichier', async () => {
    for (const c of [true, false]) expect((await lire('a.kmz', zip({ 'doc.kml': LIGNE, 'images/x.png': '?' }, c))).nom).toBe('Tour');
    const sansNom = kml('<Placemark><LineString><coordinates>6,45 6.01,45</coordinates></LineString></Placemark>');
    expect((await lire('Mercantour.kmz', zip({ 'doc.kml': sansNom }))).nom).toBe('Mercantour');
  });
});

describe('autres formats', () => {
  it('TCX : une activité, ses pauses et ses altitudes', async () => {
    const pt = (lon: number) => `<Trackpoint><Time>2026-07-01T08:00:00Z</Time><Position><LatitudeDegrees>45</LatitudeDegrees><LongitudeDegrees>${lon}</LongitudeDegrees></Position><AltitudeMeters>800</AltitudeMeters></Trackpoint>`;
    const t = await lire('sortie.tcx', `<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"><Activities><Activity><Id>x</Id><Lap><Track>${pt(6)}${pt(6.001)}<Trackpoint><Time>x</Time></Trackpoint></Track></Lap><Lap><Track>${pt(6.002)}${pt(6.003)}</Track></Lap></Activity></Activities></TrainingCenterDatabase>`);
    expect(t).toMatchObject({ nom: 'sortie', altitudes: [800, 800, 800, 800] });
    expect(t.troncons).toHaveLength(1);
  });
  it('FIT : dans les deux ordres d’octets, points sans signal écartés', async () => {
    for (const gros of [false, true]) {
      const t = await lire('123.fit', fit([[6, 45, 1200], [6.005, 999, 0], [6.01, 45, 1300]], gros));
      expect(t.morceaux[0]).toHaveLength(2);
      expect(t.morceaux[0]![1]![0]).toBeCloseTo(6.01, 5);
      expect(t.altitudes).toEqual([1200, 1300]);
      expect(t.troncons![0]!.debut).toBe((1_000_000_000 + 631_065_600) * 1000);
    }
  });
  it('FIT coupé en route : garde le début', async () => {
    const entier = fit([[6, 45, 1], [6.01, 45, 1], [6.02, 45, 1]]);
    expect((await lire('a.fit', entier.subarray(0, -5))).morceaux[0]).toHaveLength(2);
  });
  it('ZIP de plusieurs GPX, et fichier .gz', async () => {
    const t = await lire('tout.zip', zip({ '__MACOSX/a.gpx': '?', 'b/jour 2.gpx': gpx(6.5), 'b/jour 1.gpx': gpx(6) }));
    expect(t.troncons!.map((x) => x.nom)).toEqual(['jour 1', 'jour 2']);
    expect((await lire('trace.fit.gz', gzipSync(fit([[6, 45, 1], [6.01, 45, 1]])))).nom).toBe('trace');
  });
  it('refuse le reste', async () => {
    await expect(lire('a.zip', zip({ 'photo.jpg': 'x' }))).rejects.toThrow('Aucun tracé');
    await expect(lire('a.gpx', 'bonjour')).rejects.toThrow();
    await expect(lire('a.gpx', '')).rejects.toThrow();
    await expect(lire('a.zip', gzipSync(Buffer.alloc(101e6)))).rejects.toThrow('trop gros');
  });
});
