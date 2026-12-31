// Poids du sac : peser chaque affaire, dire qui la porte, et garder une liste pour une autre rando.
import { useState } from 'react';
import { useDivers } from '../hooks/useDivers';
import { kilos, peser } from '../lib/perso';
import type { Perso, Randonnee } from '../types';

interface Props {
  rando: Randonnee;
  affaires: { id: string; nom: string }[];
  prets: string[];
  surModifier: (c: Partial<Randonnee>) => void;
}

/** Sans une clé : un poids effacé ne doit pas rester à 0. */
const sans = <T,>(o: Record<string, T> | undefined, cle: string): Record<string, T> => Object.fromEntries(Object.entries(o ?? {}).filter(([k]) => k !== cle));

export default function PoidsSac({ rando, affaires, prets, surModifier }: Props) {
  const { perso } = rando;
  const { divers, changer } = useDivers();
  const [nom, setNom] = useState('');
  const [avis, setAvis] = useState('');
  const p = peser(prets, perso);
  const plusieurs = (perso?.personnes ?? 1) > 1;
  const surPerso = (c: Perso) => surModifier({ perso: { ...perso, ...c } });
  const modeles = divers?.modelesSac ?? [];
  const garder = async () => {
    const n = nom.trim() || rando.nom.slice(0, 60);
    const cochees = affaires.filter((a) => prets.includes(a.id));
    const modele = { nom: n, affaires: cochees.map((a) => a.nom), poids: Object.fromEntries(cochees.flatMap((a) => (perso?.poids?.[a.id] === undefined ? [] : [[a.nom, perso.poids[a.id]!]]))) };
    setAvis((await changer({ modelesSac: [modele, ...modeles.filter((m) => m.nom !== n)].slice(0, 20) })) ? `Liste « ${n} » gardée.` : 'Enregistrement impossible.');
    setNom('');
  };
  const reprendre = (m: (typeof modeles)[number]) => {
    const parNom = new Map(affaires.map((a) => [a.nom, a.id]));
    const ajouts = m.affaires.filter((a) => !parNom.has(a));
    const poids = Object.fromEntries(Object.entries(m.poids).map(([a, g]) => [parNom.get(a) ?? `perso:${a}`, g]));
    surModifier({ sacPerso: [...new Set([...(rando.sacPerso ?? []), ...ajouts])], perso: { ...perso, poids: { ...poids, ...perso?.poids } } });
    setAvis(`Liste « ${m.nom} » reprise${ajouts.length ? `, ${ajouts.length} affaire(s) ajoutée(s)` : ''}. Rien n’est coché : c’est à faire en remplissant le sac.`);
  };
  return (
    <details className="fiche">
      <summary>Poids du sac{p.total > 0 ? ` : ${kilos(p.total)}` : ''}</summary>
      {p.total > 0 && plusieurs && <ul className="liste">{p.porteurs.map((x) => <li key={x.nom}>{x.nom || 'Porteur pas choisi'} : <strong>{kilos(x.grammes)}</strong></li>)}</ul>}
      {p.sansPoids > 0 && <p className="note">{p.sansPoids} affaire(s) cochée(s) sans poids : le total est plus élevé.</p>}
      <p className="note">Repère courant : pas plus d’un cinquième de votre poids, eau et nourriture comprises. 1 litre d’eau pèse 1 kg.</p>
      <details>
        <summary>Peser les affaires cochées</summary>
        {!prets.length && <p className="note">Cochez d’abord des affaires.</p>}
        <ul className="liste">
          {affaires.filter((a) => prets.includes(a.id)).map((a) => (
            <li key={a.id}>{a.nom}
              <div className="ligne">
                <label>Grammes<input type="number" min="0" max="50000" step="10" inputMode="numeric" defaultValue={perso?.poids?.[a.id] ?? ''} aria-label={`Poids de ${a.nom}, en grammes`} onBlur={(e) => {
                  const v = e.target.value === '' ? undefined : Number(e.target.value);
                  if (v === perso?.poids?.[a.id]) return;
                  if (v === undefined || !(v >= 0 && v <= 50_000)) surPerso({ poids: sans(perso?.poids, a.id) });
                  else surPerso({ poids: { ...perso?.poids, [a.id]: v } });
                }} /></label>
                {plusieurs && <label>Porté par<input type="text" maxLength={30} defaultValue={perso?.porteurs?.[a.id] ?? ''} aria-label={`Qui porte ${a.nom}`} onBlur={(e) => {
                  const v = e.target.value.trim();
                  if (v !== (perso?.porteurs?.[a.id] ?? '')) surPerso({ porteurs: v ? { ...perso?.porteurs, [a.id]: v } : sans(perso?.porteurs, a.id) });
                }} /></label>}
              </div>
            </li>
          ))}
        </ul>
        {!plusieurs && <p className="note">Pour répartir entre plusieurs personnes, indiquez leur nombre dans « Budget et agenda ».</p>}
      </details>
      <h4>Mes listes</h4>
      {modeles.length > 0 && (
        <ul className="liste">{modeles.map((m) => (
          <li key={m.nom} className="ligne"><span>{m.nom} ({m.affaires.length})</span><button type="button" className="btn" onClick={() => reprendre(m)}>Reprendre</button><button type="button" className="btn" aria-label={`Effacer la liste ${m.nom}`} onClick={() => void changer({ modelesSac: modeles.filter((x) => x.nom !== m.nom) })}>✕</button></li>
        ))}</ul>
      )}
      <div className="ligne">
        <input type="text" value={nom} maxLength={60} placeholder="Été, 3 jours" aria-label="Nom de la liste" onChange={(e) => setNom(e.target.value)} />
        <button type="button" className="btn" disabled={!prets.length || !divers} onClick={() => void garder()}>Garder ce sac</button>
      </div>
      {avis && <p role="status">{avis}</p>}
    </details>
  );
}
