// Journal des erreurs, gardé sur le téléphone seulement : rien n'est envoyé. Il sert à comprendre une panne après coup.
// Dans localStorage et non dans la base : il doit rester lisible quand c'est elle qui ne répond plus.
const CLE = 'carte-rando-erreurs';
const MAX = 50;
const MAX_TEXTE = 400;

export interface Erreur {
  date: number;
  version: string;
  /** L'action en cours, en clair. */
  ou: string;
  texte: string;
  fois: number;
}

export function lireErreurs(): Erreur[] {
  try {
    const lues: unknown = JSON.parse(localStorage.getItem(CLE) ?? '[]');
    return Array.isArray(lues) ? (lues as Erreur[]) : [];
  } catch {
    return [];
  }
}

/** Les adresses perdent leurs paramètres : ils contiennent des positions. */
const decrire = (e: unknown): string => {
  const texte = e instanceof Error ? `${e.name} : ${e.message}${e.stack ? `\n${e.stack.split('\n').slice(0, 4).join('\n')}` : ''}` : String(e);
  return texte.replace(/(https?:\/\/[^\s?#]+)\?[^\s)]*/g, '$1').slice(0, MAX_TEXTE);
};

/** Sans réseau, une demande qui échoue est normale en montagne : elle chasserait du journal les vraies pannes. */
const coupure = (e: unknown): boolean =>
  typeof navigator !== 'undefined' && navigator.onLine === false && (e instanceof TypeError || (e instanceof DOMException && /^(Timeout|Network|Abort)Error$/.test(e.name))) && /fetch|network|load failed|timed? ?out|abort/i.test(e.message);

export function noter(ou: string, e: unknown): void {
  if (coupure(e)) return;
  console.error(`[carte-rando] ${ou}`, e);
  try {
    const liste = lireErreurs();
    const texte = decrire(e);
    const derniere = liste.at(-1);
    if (derniere?.ou === ou && derniere.texte.split('\n')[0] === texte.split('\n')[0]) {
      derniere.fois++;
      derniere.date = Date.now();
    } else liste.push({ date: Date.now(), version: typeof __VERSION_APPLI__ === 'undefined' ? '' : __VERSION_APPLI__, ou, texte, fois: 1 });
    localStorage.setItem(CLE, JSON.stringify(liste.slice(-MAX)));
  } catch {
    // Téléphone plein, ou worker sans localStorage : la console a déjà le message.
  }
}

/** Pour `.catch(noterDans('…'))`. */
export const noterDans = (ou: string) => (e: unknown): void => noter(ou, e);

export function viderErreurs(): void {
  try {
    localStorage.removeItem(CLE);
  } catch {
    // Stockage refusé : il n'y a rien à vider.
  }
}

/** Texte à copier dans un message. */
export const texteErreurs = (): string =>
  lireErreurs().map((e) => `${new Date(e.date).toISOString()} · ${e.version} · ${e.ou}${e.fois > 1 ? ` (${e.fois} fois)` : ''}\n${e.texte}`).join('\n\n');

/** Ce que personne n'a attrapé : erreurs de script et promesses rejetées. */
export function surveillerErreurs(): void {
  window.addEventListener('error', (e) => noter('erreur non prévue', e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => noter('promesse non attrapée', e.reason));
}
