// Export GPX : la rando entière, ou un fichier par étape pour une montre.
import { useState } from 'react';
import type { Etape } from '../lib/etapes';
import { gpxDe } from '../lib/exportGpx';
import { nomFichier, telechargerFichier } from '../lib/gpx';
import { formaterDistance } from '../lib/temps';
import type { Randonnee } from '../types';

export default function ExportGpx({ rando, etapes }: { rando: Randonnee; etapes: Etape[] }) {
  const [lieux, setLieux] = useState(true);
  const marchees = etapes.map((e, i) => ({ ...e, jour: i + 1 })).filter((e) => !e.repos && e.a - e.de > 50);
  const nom = nomFichier(rando.nom);
  return (
    <fieldset className="rayon">
      <legend>GPX, pour une montre ou une autre appli</legend>
      <label className="coche"><input type="checkbox" checked={lieux} onChange={(e) => setLieux(e.target.checked)} />Avec les refuges, l’eau et les passages délicats</label>
      <div className="ligne">
        <button type="button" className="btn" onClick={() => telechargerFichier(`${nom}.gpx`, gpxDe(rando, lieux))}>Exporter en GPX</button>
      </div>
      {marchees.length > 1 && (
        <details>
          <summary>Un fichier par étape ({marchees.length})</summary>
          <ul className="liste">
            {marchees.map((e) => (
              <li key={e.id}>
                <button type="button" className="choix" onClick={() => telechargerFichier(`jour-${e.jour}-${nom}.gpx`, gpxDe(rando, lieux, { nom: `Jour ${e.jour} : ${e.nom}`, de: e.de, a: e.a }))}>
                  <strong>Jour {e.jour}</strong><small>{e.nom}, {formaterDistance(e.a - e.de)}</small>
                </button>
              </li>
            ))}
          </ul>
          <p className="note">Le détour jusqu’à un refuge à l’écart n’est pas dans le tracé.</p>
        </details>
      )}
    </fieldset>
  );
}
