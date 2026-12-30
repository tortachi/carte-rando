// « Mes GR en plusieurs fois » : où l'on en est d'un long itinéraire, et la suite à préparer.
import { useEffect, useRef, useState } from 'react';
import { noter, noterDans } from '../lib/erreurs';
import { direAvancement, metresFaits, ouvrirSuivi, reste, suite, unir, type GrSuivi, type Morceau } from '../lib/mesGr';
import type { Resultat } from '../lib/sources/ign';
import { garderGr, listerAJour, listerGr, mettreAJour, oublierGr } from '../lib/suiviGr';
import { formaterDistance } from '../lib/temps';
import type { Position } from '../types';

const km = (m: number) => Math.round(m / 1000);
const dire = ([de, a]: Morceau) => `du km ${km(de)} au km ${km(a)}`;

/** À l'accueil. Rien tant qu'aucun long itinéraire n'est commencé. */
export default function MesGr({ surOuvrir }: { surOuvrir: (r: Resultat) => void }) {
  const [liste, setListe] = useState<GrSuivi[]>([]);
  useEffect(() => {
    let abandonne = false;
    void listerAJour().then((l) => !abandonne && setListe(l)).catch(noterDans('GR en plusieurs fois'));
    return () => {
      abandonne = true;
    };
  }, []);
  if (!liste.length) return null;
  return (
    <section className="mesgr" aria-label="Mes GR en plusieurs fois">
      <h2>Mes GR en plusieurs fois</h2>
      <ul className="liste">
        {liste.map((s) => (
          <li key={s.id}>
            <strong>{s.nom}</strong>
            <progress max={s.total} value={metresFaits(s.fait)} aria-label={`Part déjà marchée : ${s.nom}`} />
            <small className="note">{direAvancement(s)}</small>
            <div className="ligne">
              {reste(s).length > 0 && <button type="button" className="btn" onClick={() => surOuvrir({ id: s.id, nom: s.nom, source: s.source, detail: '' })}>Préparer la suite</button>}
              <button type="button" className="btn" aria-label={`Ne plus suivre ${s.nom}`} onClick={() => {
                if (!confirm(`Ne plus suivre « ${s.nom} » ? Vos randos et leurs traces restent.`)) return;
                void oublierGr(s.id).then(listerGr).then(setListe).catch(noterDans('oublier un GR'));
              }}>Ne plus suivre</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface Props {
  gr: Pick<Resultat, 'id' | 'source' | 'nom'>;
  ligne: Position[];
  total: number;
  /** « Préparer la suite » : choisir la portion dès que l'avancement est connu. */
  reprendre: boolean;
  surChoisir: (de: number, a: number, inverse: boolean) => void;
}

/** Sur la fiche d'un long itinéraire, avant de créer une rando. */
export function AvancementGr({ gr, ligne, total, reprendre, surChoisir }: Props) {
  const [suivi, setSuivi] = useState<GrSuivi | null>(null);
  const [etat, setEtat] = useState('');
  const [de, setDe] = useState('');
  const [a, setA] = useState('');
  const { id, source, nom } = gr;
  const choisir = useRef(surChoisir);
  choisir.current = surChoisir;

  useEffect(() => {
    let abandonne = false;
    void (async () => {
      const connu = (await listerGr()).find((s) => s.id === id);
      // Les traces déjà comptées ne le sont pas deux fois : un morceau retiré à la main reviendrait.
      const [compte] = await mettreAJour([ouvrirSuivi(connu, { id, source, nom }, ligne, total)]);
      if (compte && (connu || compte.fait.length)) await garderGr(compte);
      if (abandonne || !compte) return;
      setSuivi(compte);
      const s = reprendre ? suite(compte) : null;
      if (s) choisir.current(s.de, s.a, s.inverse);
    })().catch((e) => {
      noter('avancement d’un GR', e);
      if (!abandonne) setEtat('Avancement illisible pour le moment.');
    });
    return () => {
      abandonne = true;
    };
  }, [id, source, nom, ligne, total, reprendre]);

  if (!suivi) return etat ? <p className="note">{etat}</p> : null;
  const garder = (fait: Morceau[]) => {
    const s = { ...suivi, fait };
    setSuivi(s);
    void garderGr(s).then(() => setEtat(''), (e) => {
      noter('garder un GR', e);
      setEtat('Enregistrement impossible : le téléphone manque peut-être de place.');
    });
  };
  const ajouter = () => {
    const [x, y] = [de, a].map((v) => Number(v.replace(',', '.')) * 1000) as [number, number];
    if (de === '' || a === '' || !(x >= 0 && y > x && x < total)) return setEtat(`Donnez deux kilomètres, entre 0 et ${Math.ceil(total / 1000)}, le plus petit d’abord.`);
    garder(unir([...suivi.fait, [x, Math.min(y, total)]]));
    setDe('');
    setA('');
  };
  const commence = suivi.fait.length > 0;
  return (
    <details className="fiche" open={commence}>
      <summary>{commence ? `Déjà marché : ${direAvancement(suivi)}` : 'Vous en avez déjà marché une partie ?'}</summary>
      {commence && (
        <>
          <progress max={total} value={metresFaits(suivi.fait)} aria-label="Part déjà marchée" />
          <ul className="liste">
            {suivi.fait.map((m) => (
              <li key={m.join('-')} className="ligne">✓ Marché {dire(m)} <button type="button" className="btn" aria-label={`Retirer ${dire(m)}`} onClick={() => garder(suivi.fait.filter((x) => x !== m))}>Retirer</button></li>
            ))}
            {reste(suivi).map((m) => (
              <li key={m.join('-')} className="ligne">Reste {dire(m)}, {formaterDistance(m[1] - m[0])} <button type="button" className="btn" aria-label={`Choisir ${dire(m)}`} onClick={() => surChoisir(m[0], m[1], false)}>Choisir</button></li>
            ))}
          </ul>
        </>
      )}
      <div className="ligne">
        <label>Marché du km<input type="number" min="0" step="0.1" value={de} onChange={(e) => setDe(e.target.value)} /></label>
        <label>jusqu’au km<input type="number" min="0" step="0.1" value={a} onChange={(e) => setA(e.target.value)} /></label>
        <button type="button" className="btn" onClick={ajouter}>Ajouter</button>
      </div>
      {etat && <p role="status">{etat}</p>}
      <p className="note">Les traces GPS de vos randos sont comptées seules, à 150 m près. Le total reste, même si vous retirez une rando.</p>
    </details>
  );
}
