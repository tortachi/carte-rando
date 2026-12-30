// Venir en voiture : où se garer aux deux bouts, et comment retrouver sa voiture.
import { memo } from 'react';
import Icone from './Icone';
import { lienRetour, lienRoute } from '../lib/correspondance';
import { estBoucle } from '../lib/sources/parkings';
import { formaterDistance } from '../lib/temps';
import type { Parking, Randonnee } from '../types';

function Voiture({ rando, etat, surLire }: { rando: Randonnee; etat: '' | 'lecture' | 'echec'; surLire: () => void }) {
  const { parkings, ligne } = rando;
  const boucle = estBoucle(ligne);
  const liste = (l: Parking[]) =>
    l.length ? (
      <ul className="liste">
        {l.map((p) => (
          <li key={p.id}>
            <strong>🅿️ {p.nom}</strong>
            <small>{[`à ${formaterDistance(p.vol)} à vol d’oiseau`, p.places && `${p.places} places`, p.payant === undefined ? 'prix non renseigné' : p.payant ? 'payant' : 'gratuit'].filter(Boolean).join(' · ')}</small>
            {p.limite && <small>⚠ Durée limitée : {p.limite.replace(/\bdays?\b/, 'jours').replace(/\bhours?\b/, 'h').replace(/\bminutes?\b/, 'min')}</small>}
            <small><a href={lienRoute(p.position)} target="_blank" rel="noopener noreferrer">Itinéraire en voiture</a></small>
          </li>
        ))}
      </ul>
    ) : <p>Aucun parking connu à moins de 1,5 km.</p>;
  // Sans parking connu, on garde le bout du parcours.
  const garee = (l: Parking[] | undefined, bout: number) => l?.[0]?.position ?? ligne.at(bout)!;
  return (
    <details className="fiche">
      <summary><Icone nom="voiture" /><span>Venir en voiture</span></summary>
      {etat === 'lecture' && <p className="note" role="status">Recherche des parkings dans OpenStreetMap…</p>}
      {(etat === 'echec' || (!parkings && !etat)) && <p className="note" role="status">{etat === 'echec' ? 'Parkings non lus : le service d’OpenStreetMap ne répond pas.' : 'Parkings pas encore lus.'} <button type="button" className="btn" onClick={surLire}>{etat === 'echec' ? 'Réessayer' : 'Lire maintenant'}</button></p>}
      {parkings && (
        <>
          <h4>{boucle ? 'Départ et arrivée' : 'Départ'}</h4>
          {liste(parkings.depart)}
          {!boucle && <><h4>Arrivée</h4>{liste(parkings.arrivee)}</>}
        </>
      )}
      {!boucle && (
        <>
          <h4>Retrouver sa voiture</h4>
          <p>Le parcours ne revient pas au départ. Le plus sûr : garez-vous à l’arrivée et rejoignez le départ en transports avant de marcher. Vous finirez à votre voiture, sans car à ne pas manquer.</p>
          <div className="ligne">
            <a className="btn" href={lienRetour(garee(parkings?.arrivee, -1), ligne[0]!)} target="_blank" rel="noopener noreferrer">De l’arrivée au départ</a>
            <a className="btn" href={lienRetour(ligne.at(-1)!, garee(parkings?.depart, 0))} target="_blank" rel="noopener noreferrer">Revenir après la rando</a>
          </div>
          <p className="note">Horaires des transports sur Google Maps, avec réseau : choisissez votre jour. S’il ne trouve rien, demandez un taxi à votre dernier hébergement.</p>
        </>
      )}
      <p className="note">© Les contributeurs d’OpenStreetMap (ODbL). Vérifiez sur place que l’on peut y laisser une voiture {rando.nuits.length ? 'plusieurs nuits' : 'la journée'}, et n’y laissez rien de visible. En hiver, la route peut être fermée.</p>
    </details>
  );
}

export default memo(Voiture);
