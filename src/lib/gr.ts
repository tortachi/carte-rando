// Lien vers la page d'un GR sur gr-infos.com. Lien seulement : leurs contenus sont à usage privé.

/** « GR 55 », « GR®20 » → « 55 », « 20 » ; les GR de Pays et les variantes (GR 5A) n'ont pas de numéro ici. */
export const numeroGr = (texte: string): string | undefined => /\bGR®?\s?(\d{1,3})\b/i.exec(texte)?.[1];

export const lienGr = (numero: string): string => `https://www.gr-infos.com/gr${Number(numero)}.htm`;
