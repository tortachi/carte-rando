// Coordonnées UTM (WGS 84) : celles des cartes papier et de certains secours.
import type { Position } from '../types';

const A = 6378137;
const F = 1 / 298.257223563;
const K0 = 0.9996;
const BANDES = 'CDEFGHJKLMNPQRSTUVWX';

export function enUtm([lon, lat]: Position): { fuseau: number; bande: string; est: number; nord: number } | null {
  if (lat < -80 || lat > 84) return null;
  let fuseau = Math.min(60, Math.floor((lon + 180) / 6) + 1);
  // Norvège et Svalbard : fuseaux élargis
  if (lat >= 56 && lat < 64 && lon >= 3 && lon < 12) fuseau = 32;
  if (lat >= 72 && lon >= 0 && lon < 42) fuseau = lon < 9 ? 31 : lon < 21 ? 33 : lon < 33 ? 35 : 37;
  const rad = Math.PI / 180;
  const [f, l] = [lat * rad, (lon - (fuseau * 6 - 183)) * rad];
  const e2 = F * (2 - F);
  const ep = e2 / (1 - e2);
  const n = A / Math.sqrt(1 - e2 * Math.sin(f) ** 2);
  const t = Math.tan(f) ** 2;
  const c = ep * Math.cos(f) ** 2;
  const a = Math.cos(f) * l;
  const m = A * ((1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256) * f
    - ((3 * e2) / 8 + (3 * e2 ** 2) / 32 + (45 * e2 ** 3) / 1024) * Math.sin(2 * f)
    + ((15 * e2 ** 2) / 256 + (45 * e2 ** 3) / 1024) * Math.sin(4 * f)
    - ((35 * e2 ** 3) / 3072) * Math.sin(6 * f));
  const est = 500_000 + K0 * n * (a + ((1 - t + c) * a ** 3) / 6 + ((5 - 18 * t + t ** 2 + 72 * c - 58 * ep) * a ** 5) / 120);
  const nord = K0 * (m + n * Math.tan(f) * (a ** 2 / 2 + ((5 - t + 9 * c + 4 * c ** 2) * a ** 4) / 24 + ((61 - 58 * t + t ** 2 + 600 * c - 330 * ep) * a ** 6) / 720)) + (lat < 0 ? 10_000_000 : 0);
  return { fuseau, bande: BANDES[Math.min(19, Math.floor((lat + 80) / 8))]!, est: Math.floor(est), nord: Math.floor(nord) };
}
export function direUtm(p: Position): string {
  const u = enUtm(p);
  const espace = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, ' ');
  return u ? `${u.fuseau}${u.bande} ${espace(u.est)} E ${espace(u.nord)} N` : '';
}
