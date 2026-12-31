// Une rando relue du téléphone est une copie neuve : on reprend ce qui n'a pas changé dans celle d'avant, pour ne pas tout recalculer.

const simple = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && Object.getPrototypeOf(x) === Object.prototype;

/** Même contenu ? Seuls les tableaux et les objets simples sont comparés en profondeur. */
export function pareils(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => pareils(x, b[i]));
  if (!simple(a) || !simple(b)) return false;
  const cles = Object.keys(a);
  return cles.length === Object.keys(b).length && cles.every((c) => c in b && pareils(a[c], b[c]));
}

/** `apres`, avec les champs de `avant` là où ils disent la même chose ; `avant` lui-même si rien n'a changé. */
export function reprendre<T extends { id: string }>(avant: T | null, apres: T | null): T | null {
  if (!avant || !apres || avant === apres || avant.id !== apres.id) return apres;
  let change = Object.keys(avant).length !== Object.keys(apres).length;
  const r = { ...apres };
  for (const c of Object.keys(apres) as (keyof T)[]) {
    if (c in avant && pareils(avant[c], apres[c])) r[c] = avant[c];
    else change = true;
  }
  return change ? r : avant;
}
