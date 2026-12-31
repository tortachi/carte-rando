// Dates au format AAAA-MM-JJ, sans surprise de fuseau horaire.
const deux = (n: number) => String(n).padStart(2, '0');

/** Aujourd'hui, à l'heure du téléphone. */
export const aujourdHui = (d = new Date()): string => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;

export const ajouterJours = (date: string, n: number): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** « 08:00 » plus ou moins des minutes ; `jour` : 0 le jour même, −1 la veille, 1 le lendemain. */
export function ajouterMinutes(heure: string, minutes: number): { heure: string; jour: number } {
  const [h, m] = heure.split(':').map(Number) as [number, number];
  const t = h * 60 + m + minutes;
  const jour = Math.floor(t / 1440);
  const reste = t - jour * 1440;
  return { heure: `${deux(Math.floor(reste / 60))}:${deux(reste % 60)}`, jour };
}

// Préparés une fois : en créer un par date prend plus de temps que tout le reste de l'écran.
const JOUR = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const horloges = new Map<string, Intl.DateTimeFormat>();
function horloge(fuseau: string): Intl.DateTimeFormat {
  let h = horloges.get(fuseau);
  if (!h) horloges.set(fuseau, (h = new Intl.DateTimeFormat('en-GB', { timeZone: fuseau, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })));
  return h;
}

/** « mer. 30 déc. » */
export const formaterJour = (date: string): string =>
  JOUR.format(new Date(`${date}T12:00:00Z`))
    .replace(/ 1 /, ' 1er ');

export const formaterInstant = (t: number): string =>
  new Date(t).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** L'instant où il est `heure` le `date` à un endroit, quelle que soit l'heure du téléphone. */
export function instantA(date: string, heure: string, fuseau?: string | undefined): Date {
  if (!fuseau) return new Date(`${date}T${heure}:00`);
  const utc = Date.parse(`${date}T${heure}:00Z`);
  const decalage = (t: number): number => {
    const p = Object.fromEntries(horloge(fuseau).formatToParts(t).map((x) => [x.type, x.value]));
    return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`) - t;
  };
  return new Date(utc - decalage(utc - decalage(utc)));
}
