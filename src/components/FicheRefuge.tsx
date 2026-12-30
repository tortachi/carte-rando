// Fiche d'un hébergement (refuges.info, ou IGN pour les villages), gardée sur le téléphone : lisible sans réseau.
import { formaterJour } from '../lib/dates';
import { vientDeLIgn } from '../lib/sources/logements';
import { vientDOsm } from '../lib/sources/overpass';
import { direHoraires } from '../lib/ravitaillement';
import type { Poi } from '../types';

export default function FicheRefuge({ poi }: { poi: Poi }) {
  const f = poi.fiche;
  if (!f) return null;
  return (
    <details className="fiche">
      <summary>Fiche : {poi.nom}</summary>
      <p>{poi.detail}</p>
      {f.osm && (
        <>
          <p>
            D’après OpenStreetMap, « {f.osm.nom} »{f.osm.horaires && ` : ${direHoraires(f.osm.horaires)}`}
            {f.osm.majLe && ` (fiche du ${formaterJour(f.osm.majLe)} ${f.osm.majLe.slice(0, 4)})`}. Vérifiez que c’est bien le même endroit.
          </p>
          <div className="ligne">
            {f.osm.tel && f.telephones.length === 0 && <a className="btn" href={`tel:${f.osm.tel.replace(/[^+\d]/g, '')}`}>Appeler {f.osm.tel}</a>}
            {f.osm.site && <a className="btn" href={f.osm.site} target="_blank" rel="noopener noreferrer">Site internet</a>}
          </div>
        </>
      )}
      {f.telephones.length > 0 && (
        <div className="ligne">
          {f.telephones.map((t) => (
            <a key={t} className="btn" href={`tel:${t.replace(/[^+\d]/g, '')}`}>Appeler {t}</a>
          ))}
        </div>
      )}
      {f.equipements.length > 0 && <ul>{f.equipements.map((e) => <li key={e}>{e}</li>)}</ul>}
      {f.remarque && <><h4>Remarques</h4><p className="texte">{f.remarque}</p></>}
      {f.acces && <><h4>Accès</h4><p className="texte">{f.acces}</p></>}
      {f.contact && <><h4>Contact et propriétaire</h4><p className="texte">{f.contact}</p></>}
      <p className="note">
        {vientDOsm(poi) ? '© Les contributeurs d’OpenStreetMap (ODbL) : vérifiez l’ouverture avant d’y compter' : vientDeLIgn(poi) ? `IGN BD TOPO : l’IGN ne donne ni téléphone, ni ouverture, ni places. ${f.osm ? 'Appelez' : 'Cherchez le nom et appelez'} avant d’y compter` : '© Les contributeurs de refuges.info (CC BY-SA)'}{f.majLe && ` · fiche modifiée le ${formaterJour(f.majLe)} ${f.majLe.slice(0, 4)}`}.{' '}
        {poi.lien && <a href={poi.lien} target="_blank" rel="noopener noreferrer">Voir en ligne</a>}
      </p>
    </details>
  );
}
