// Espaces protégés traversés, avec leurs règles quand une source officielle les donne.
import Icone from './Icone';
import { formaterJour } from '../lib/dates';
import { direRegles, REGLES_RELEVEES_LE, reglesDe, titreZone } from '../lib/reglementation';
import type { Zone } from '../types';

const km = (m: number) => (m / 1000).toFixed(1).replace('.', ',');

export default function Zones({ zones }: { zones: Zone[] }) {
  return (
    <details className="fiche">
      <summary><Icone nom="bouclier" /><span>Zones réglementées {zones.length > 0 ? `(${zones.length})` : ': aucune repérée'}</span></summary>
      {zones.length > 0 && (
        <ul className="liste">
          {zones.map((z) => (
            <li key={z.id}>
              <strong>{titreZone(z)}</strong>
              <small className="note"> {z.passages.map((p) => `km ${km(p.de)} à ${km(p.a)}`).join(' · ')}</small>
              {direRegles(z).map((r) => <div key={r}>{r}</div>)}
              <a href={reglesDe(z).lien} target="_blank" rel="noopener">Page officielle</a>
            </li>
          ))}
        </ul>
      )}
      <p className="note">
        Limites : Patrinat (OFB, MNHN). Règles des parcs résumées le {formaterJour(REGLES_RELEVEES_LE)} {REGLES_RELEVEES_LE.slice(0, 4)}, souvent avec des exceptions (chien guide, secteur fermé) : la page officielle et les panneaux font foi.
        Hors de ces zones, une commune, un propriétaire ou un site classé peut aussi avoir ses règles.
      </p>
    </details>
  );
}
