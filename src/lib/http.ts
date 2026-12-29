// Requêtes JSON avec une durée limite : en montagne, un réseau faible peut ne jamais répondre.
export async function lireJson<T>(url: string, service: string, delaiMs = 45_000): Promise<T> {
  const reponse = await fetch(url, { signal: AbortSignal.timeout(delaiMs) });
  if (!reponse.ok) throw new Error(`${service} : ${reponse.status}`);
  return (await reponse.json()) as T;
}
