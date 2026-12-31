// Fichier à plusieurs tracés : choisir lesquels, dans quel ordre, et les réunir.
import { useState } from 'react';
import { noter } from '../lib/erreurs';
import { longueur } from '../lib/geo';
import { reunir } from '../lib/reunir';
import { cheminAPied } from '../lib/sources/transports';
import { formaterDistance } from '../lib/temps';
import type { Trace } from '../types';

interface Props {
  trace: Trace;
  /** Déplié d'office quand une partie du fichier serait laissée de côté. */
  ouvert: boolean;
  surTrace: (t: Trace) => void;
  setEtat: (s: string) => void;
}

export default function Troncons({ trace, ouvert, surTrace, setEtat }: Props) {
  const tous = trace.troncons ?? [];
  const [ordre, setOrdre] = useState(() => tous.map((_, i) => i));
  const [coches, setCoches] = useState(() => new Set(ordre));
  const [occupe, setOccupe] = useState(false);
  const choisis = ordre.filter((i) => coches.has(i)).map((i) => tous[i]!);

  const monter = (rang: number) => setOrdre(ordre.map((x, k) => (k === rang - 1 ? ordre[rang]! : k === rang ? ordre[rang - 1]! : x)));
  const cocher = (i: number, oui: boolean) => setCoches(new Set(oui ? [...coches, i] : [...coches].filter((x) => x !== i)));

  async function valider() {
    setOccupe(true);
    setEtat('Raccord des tracés…');
    try {
      const { ligne, altitudes, heures, trous } = await reunir(choisis, async (de, a, maxM) => (await cheminAPied(de, a, maxM, 100))?.ligne);
      const { troncons: _, ...reste } = trace;
      surTrace({ ...reste, ...(choisis.length === 1 ? { nom: choisis[0]!.nom } : {}), morceaux: [ligne], altitudes, heures });
      const droits = trous.filter((t) => !t.chemin);
      setEtat([
        choisis.length > 1 ? `${choisis.length} tracés réunis.` : 'Tracé choisi.',
        trous.length > droits.length ? `${trous.length - droits.length} trou${trous.length - droits.length > 1 ? 's' : ''} rempli${trous.length - droits.length > 1 ? 's' : ''} par un chemin de l’IGN : vérifiez sur la carte.` : '',
        droits.length ? `⚠ Sans chemin trouvé, ligne droite de ${droits.map((t) => `${formaterDistance(t.metres)} après « ${t.apres} »`).join(', ')} : elle ne se suit pas.` : '',
      ].filter(Boolean).join(' '));
    } catch (e) {
      if (!(e instanceof RangeError)) noter('réunir des tracés', e);
      setEtat(e instanceof RangeError ? e.message : 'Raccord impossible. Réessayez.');
      setOccupe(false);
    }
  }

  return (
    <details className="troncons" open={ouvert}>
      <summary>{tous.length} tracés dans l’import : choisir et réunir</summary>
      <ul className="liste">
        {ordre.map((i, rang) => (
          <li key={i} className="ligne">
            <label className="coche"><input type="checkbox" checked={coches.has(i)} onChange={(e) => cocher(i, e.target.checked)} /><span>{tous[i]!.nom}<small>{formaterDistance(longueur(tous[i]!.ligne))}</small></span></label>
            {rang > 0 && <button type="button" className="btn" aria-label={`Monter ${tous[i]!.nom}`} onClick={() => monter(rang)}>↑</button>}
          </li>
        ))}
      </ul>
      <button type="button" className="btn main" disabled={occupe || !choisis.length} onClick={() => void valider()}>{choisis.length === 1 ? 'Garder ce tracé' : `Réunir ${choisis.length} tracés`}</button>
      <p className="note">Mis bout à bout dans cet ordre. Un trou est rempli par le chemin le plus court, avec du réseau.</p>
    </details>
  );
}
