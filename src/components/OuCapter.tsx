// Pas de réseau : les endroits du parcours les plus dégagés à proximité, d'après le relief gardé sur le téléphone.
import { useState } from 'react';
import { endroitsDegages, type Degage } from '../lib/degage';
import { lireRelief } from '../lib/db';
import { noter } from '../lib/erreurs';
import { formaterDistance, formaterDuree } from '../lib/temps';
import type { Randonnee, Reglages } from '../types';

export default function OuCapter({ rando, d, reglages }: { rando: Randonnee; d: number; reglages: Reglages }) {
  const [etat, setEtat] = useState('');
  const [mieux, setMieux] = useState<Degage[]>([]);
  async function chercher() {
    setEtat('Calcul…');
    setMieux([]);
    try {
      const relief = await lireRelief(rando.ligne);
      const r = relief && endroitsDegages(relief, rando.ligne, rando.profil, d, reglages);
      if (!r || r.ici === null) return setEtat('Relief pas sur ce téléphone : essayez plus haut, loin des parois et du fond de vallée.');
      setMieux(r.mieux);
      setEtat(r.mieux.length ? '' : 'Aucun endroit du parcours nettement plus dégagé à moins de 3 km. Essayez ici, téléphone levé, puis par SMS.');
    } catch (e) {
      noter('où capter', e);
      setEtat('Calcul impossible.');
    }
  }
  return (
    <>
      <button type="button" className="btn" onClick={() => void chercher()}>Pas de réseau : où essayer ?</button>
      {etat && <p role="status">{etat}</p>}
      {mieux.length > 0 && (
        <>
          <ol className="replis">
            {mieux.map((e) => (
              <li key={e.d}>
                <strong>{e.sens === 'avant' ? 'Avancer' : 'Reculer'} de {formaterDistance(Math.abs(e.d - d))}</strong>
                <span>{formaterDuree(e.heures)}{e.alt !== null && ` · vers ${Math.round(e.alt)} m`} · horizon dégagé à {Math.round(e.ouvert * 100)} %</span>
              </li>
            ))}
          </ol>
          <p className="note">D’après le relief seulement : l’appli ne connaît pas les antennes. Ne laissez pas un blessé seul pour cela si vous pouvez l’éviter, et restez à l’abri en cas d’orage.</p>
        </>
      )}
    </>
  );
}
