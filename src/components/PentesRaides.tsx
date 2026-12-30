// Passages raides du parcours, ou dominés par une pente raide.
import Icone from './Icone';
import { decrirePente, longueurPentes } from '../lib/pentes';
import { formaterDistance } from '../lib/temps';
import type { Pentes } from '../types';

export default function PentesRaides({ pentes, avalanches = [] }: { pentes: Pentes; avalanches?: string[] }) {
  const { passages, couverture } = pentes;
  const incomplet = couverture < 0.98;
  if (couverture === 0) return <p className="note">⛰️ Pentes non calculées : relief inconnu ici.</p>;
  return (
    <details className="fiche">
      <summary><Icone nom="massif" /><span>Pentes raides{passages.length > 0 ? ` (${formaterDistance(longueurPentes(pentes, 'sur') + longueurPentes(pentes, 'dessous'))})` : ' : aucune repérée'}</span></summary>
      {passages.length > 0 && (
        <>
          <p>
            <i className="puce sur" /> En terrain raide : {formaterDistance(longueurPentes(pentes, 'sur'))}<br />
            <i className="puce dessous" /> Sous une pente raide : {formaterDistance(longueurPentes(pentes, 'dessous'))}
          </p>
          <ul className="liste">
            {passages.map((p) => <li key={`${p.type}${p.de}`}><i className={`puce ${p.type}`} /> {decrirePente(p)}</li>)}
          </ul>
        </>
      )}
      {avalanches.map((a) => <p key={a}>❄️ Risque d’avalanche, {a}</p>)}
      {incomplet && <p>⚠ Relief connu sur {Math.floor(couverture * 100)} % du parcours seulement.</p>}
      <p className="note">
        Pentes d’environ 30° et plus, celles où partent la plupart des avalanches de plaque. Calcul à 35 m près : un couloir ou un ressaut étroit peut manquer.
        Avec du réseau, le calque « Pentes IGN » de la carte est plus précis. Ceci n’est pas un avis sur le risque : en neige, lisez le bulletin d’avalanche de Météo-France.
      </p>
    </details>
  );
}
