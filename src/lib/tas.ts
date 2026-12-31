// File de priorité pour les plus courts chemins.
/** File de priorité : tas binaire de [coût, nœud]. */
export class Tas {
  private t: [number, number][] = [];
  ajouter(x: [number, number]) {
    let i = this.t.push(x) - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.t[p]![0] <= x[0]) break;
      this.t[i] = this.t[p]!;
      i = p;
    }
    this.t[i] = x;
  }
  retirer(): [number, number] | undefined {
    const tete = this.t[0];
    const x = this.t.pop();
    if (!tete || !x || !this.t.length) return tete;
    let i = 0;
    for (;;) {
      let f = 2 * i + 1;
      if (f >= this.t.length) break;
      if (f + 1 < this.t.length && this.t[f + 1]![0] < this.t[f]![0]) f++;
      if (this.t[f]![0] >= x[0]) break;
      this.t[i] = this.t[f]!;
      i = f;
    }
    this.t[i] = x;
    return tete;
  }
}
