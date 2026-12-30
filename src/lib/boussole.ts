// Boussole du téléphone : la direction où l'on regarde, téléphone à plat ou levé devant soi. Hors de React : elle parle dix fois par seconde.

interface Mesure extends Partial<Pick<DeviceOrientationEvent, 'alpha' | 'beta' | 'gamma' | 'absolute'>> {
  /** iPhone : cap du haut du téléphone, déjà corrigé de son inclinaison. */
  webkitCompassHeading?: number;
  /** iPhone : erreur en degrés ; négative si la boussole est perturbée. */
  webkitCompassAccuracy?: number;
}
type Demande = { requestPermission?: () => Promise<PermissionState> };

const RAD = Math.PI / 180;
export const tour = (d: number): number => ((d % 360) + 360) % 360;
/** Le plus court chemin d'un cap à l'autre, de -180 à 180. */
export const ecartCap = (de: number, vers: number): number => tour(vers - de + 180) - 180;

/** Cap en degrés, 0 au nord ; null si le téléphone ne sait pas où est le nord. `ecran` : angle dont l'affichage a tourné. */
export function capDe(e: Mesure, ecran = 0): number | null {
  if (typeof e.webkitCompassHeading === 'number') return (e.webkitCompassAccuracy ?? 0) < 0 ? null : tour(e.webkitCompassHeading + ecran);
  if (!e.absolute || typeof e.alpha !== 'number' || typeof e.beta !== 'number' || typeof e.gamma !== 'number') return null;
  const [a, b, g, o] = [e.alpha * RAD, e.beta * RAD, e.gamma * RAD, ecran * RAD];
  const [ca, sa, cb, sb, cg, sg] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(g), Math.sin(g)];
  // Axes du téléphone vus du sol (est, nord) : sa droite, son haut, et le dos de l'appareil.
  const droite = [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg] as const;
  const haut = [-sa * cb, ca * cb] as const;
  const dos = [-(ca * sg + sa * sb * cg), -(sa * sg - ca * sb * cg)] as const;
  // À plat, le haut de l'écran montre la direction ; levé, c'est le dos. Leur somme passe de l'un à l'autre sans saut.
  const est = haut[0] * Math.cos(o) + droite[0] * Math.sin(o) + dos[0];
  const nord = haut[1] * Math.cos(o) + droite[1] * Math.sin(o) + dos[1];
  return Math.hypot(est, nord) < 0.1 ? null : tour(Math.atan2(est, nord) / RAD);
}

export const boussolePossible = (): boolean => typeof DeviceOrientationEvent !== 'undefined' && navigator.maxTouchPoints > 0;

/** À appeler depuis un appui : l'iPhone demande la permission. */
export async function autoriserBoussole(): Promise<boolean> {
  const { requestPermission } = DeviceOrientationEvent as unknown as Demande;
  if (!requestPermission) return true;
  return (await requestPermission.call(DeviceOrientationEvent)) === 'granted';
}

/** Part de la nouvelle mesure : le capteur tremble de quelques degrés. */
const LISSAGE = 0.25;
const SILENCE_MS = 3000;

/** Suit le cap jusqu'à l'appel de la fonction rendue. `surSilence` : pas de boussole, ou elle ne répond pas. */
export function suivreBoussole(surCap: (cap: number) => void, surSilence: () => void): () => void {
  let cap: number | null = null;
  let dit: number | null = null;
  const attente = setTimeout(surSilence, SILENCE_MS);
  const lire = (e: Event) => {
    const lu = capDe(e as unknown as Mesure, screen.orientation?.angle ?? 0);
    if (lu === null) return;
    clearTimeout(attente);
    cap = cap === null ? lu : tour(cap + LISSAGE * ecartCap(cap, lu));
    if (dit !== null && Math.abs(ecartCap(dit, cap)) < 1) return;
    dit = cap;
    surCap(cap);
  };
  // Android donne le nord dans un événement à part ; l'iPhone, dans l'événement ordinaire.
  const evenement = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
  window.addEventListener(evenement, lire);
  return () => {
    clearTimeout(attente);
    window.removeEventListener(evenement, lire);
  };
}
