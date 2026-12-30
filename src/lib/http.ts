// Requêtes JSON avec une durée limite : en montagne, un réseau faible peut ne jamais répondre.

/** Attentes avant de redemander. Aucune dans les tests. */
const ATTENTES_MS = import.meta.env.MODE === 'test' ? [0, 0] : [1000, 4000];
/** La réponse, ou `defaut` si elle tarde trop. */
export const auPlus = <T>(ms: number, reponse: Promise<T>, defaut: T): Promise<T> => {
  let minuterie: ReturnType<typeof setTimeout>;
  return Promise.race([reponse, new Promise<T>((suite) => { minuterie = setTimeout(() => suite(defaut), ms); })]).finally(() => clearTimeout(minuterie));
};
export const patienter = (ms: number) => new Promise((suite) => setTimeout(suite, ms));

/**
 * Redemande quand le service est débordé (429, 5xx). L'IGN répond aussi « 400 » à une demande correcte
 * quand il est chargé : `refus400` le fait réessayer. Sans réseau, l'échec est immédiat.
 */
export async function interroger(url: string, delaiMs = 45_000, refus400 = false): Promise<Response> {
  for (let essai = 0; ; essai++) {
    const reponse = await fetch(url, { signal: AbortSignal.timeout(delaiMs) });
    const passager = reponse.status === 429 || reponse.status >= 500 || (refus400 && reponse.status === 400);
    const attente = ATTENTES_MS[essai];
    if (!passager || attente === undefined) return reponse;
    // Un peu de hasard : sinon toutes les demandes refusées ensemble reviennent ensemble.
    await patienter(attente * (1 + Math.random() / 2));
  }
}

export async function lireJson<T>(url: string, service: string, delaiMs = 45_000): Promise<T> {
  const reponse = await interroger(url, delaiMs, url.startsWith('https://data.geopf.fr/'));
  if (!reponse.ok) throw new Error(`${service} : ${reponse.status}`);
  return (await reponse.json()) as T;
}
