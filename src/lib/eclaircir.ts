// Repères de la carte : vus de loin, ceux qui se chevauchent se cachent derrière le plus important.

/** Place à l'écran, en pixels. `rang` : le plus petit passe d'abord. */
export interface Place {
  x: number;
  y: number;
  rang: number;
}

/** Pour chaque repère, dit s'il se montre : aucun n'est à moins de `ecart` pixels d'un autre déjà montré. Le rang 0 se montre toujours. */
export function eclaircir(places: Place[], ecart: number): boolean[] {
  const montres = places.map(() => false);
  // Rangés par carrés de la taille de l'écart : seuls les neuf carrés voisins sont à comparer.
  const carres = new Map<string, Place[]>();
  const ordre = places.map((_, i) => i).sort((i, j) => places[i]!.rang - places[j]!.rang || i - j);
  for (const i of ordre) {
    const p = places[i]!;
    const [cx, cy] = [Math.floor(p.x / ecart), Math.floor(p.y / ecart)];
    const serre = () => [-1, 0, 1].some((dx) => [-1, 0, 1].some((dy) =>
      carres.get(`${cx + dx}/${cy + dy}`)?.some((v) => Math.hypot(v.x - p.x, v.y - p.y) < ecart)));
    if (p.rang > 0 && serre()) continue;
    montres[i] = true;
    const cle = `${cx}/${cy}`;
    const carre = carres.get(cle);
    if (carre) carre.push(p);
    else carres.set(cle, [p]);
  }
  return montres;
}
