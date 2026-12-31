// Mes réservations : pour chaque nuit, où on en est, le prix, et un mot. Gardé sur le téléphone, jamais partagé.
import { formaterJour } from '../lib/dates';
import { ETATS_RESERVATION, euros, noterReservation, resumer, type Nuitee } from '../lib/reservations';
import { telephonesDe } from '../lib/sources/overpass';
import type { Randonnee, Reservation } from '../types';

interface Props {
  rando: Randonnee;
  liste: Nuitee[];
  surModifier: (c: Partial<Randonnee>) => void;
}

function Ligne({ n, rando, surModifier }: Omit<Props, 'liste'> & { n: Nuitee }) {
  const { poi, reservation: r } = n;
  const noter = (c: Parameters<typeof noterReservation>[2], recaler = false) => surModifier({ reservations: noterReservation(rando, n, c, recaler) });
  return (
    <li>
      <strong>{poi.nom}</strong>
      <small className="note"> {[n.date ? `nuit du ${formaterJour(n.date)}` : 'jour de départ pas choisi', n.nuits > 1 && `${n.nuits} nuits`].filter(Boolean).join(', ')}</small>
      {n.decalage && <p className="alerte">⚠ {n.decalage} <button type="button" className="btn" onClick={() => noter({}, true)}>Le refuge est prévenu</button></p>}
      <div className="ligne">
        <label>Où en êtes-vous ?
          <select value={r.etat} aria-label={`Réservation à ${poi.nom}`} onChange={(e) => noter({ etat: e.target.value as Reservation['etat'] })}>
            {Object.entries(ETATS_RESERVATION).map(([id, nom]) => <option key={id} value={id}>{nom}</option>)}
          </select>
        </label>
        {r.etat !== 'inutile' && (
          <label>Prix (€)
            <input key={r.prix ?? ''} type="number" min="0" max="10000" step="0.01" inputMode="decimal" defaultValue={r.prix ?? ''} aria-label={`Prix à ${poi.nom}`} onBlur={(e) => {
              const v = e.target.value === '' ? undefined : Number(e.target.value);
              if (v === r.prix) return;
              if (v === undefined || (v >= 0 && v <= 10_000)) noter({ prix: v });
              else e.target.value = String(r.prix ?? '');
            }} />
          </label>
        )}
      </div>
      {r.etat !== 'inutile' && r.etat !== 'paye' && <label className="coche"><input type="checkbox" checked={r.carte === true} aria-label={`${poi.nom} prend la carte bancaire`} onChange={(e) => noter({ carte: e.target.checked })} />Prend la carte</label>}
      {r.etat !== 'inutile' && (
        <label className="bloc">Un mot (nom donné, arrhes, repas…)
          <input key={r.note ?? ''} type="text" maxLength={200} defaultValue={r.note ?? ''} aria-label={`Note pour ${poi.nom}`} onBlur={(e) => e.target.value.trim() !== (r.note ?? '') && noter({ note: e.target.value.trim() })} />
        </label>
      )}
      {(r.etat === 'appeler' || r.etat === 'attente' || n.decalage) && (
        <div className="ligne">
          {telephonesDe(poi).map((t) => <a key={t} className="btn" href={`tel:${t.replace(/[^+\d]/g, '')}`}>Appeler {t}</a>)}
        </div>
      )}
    </li>
  );
}

export default function Reservations({ rando, liste, surModifier }: Props) {
  if (!liste.length) return <p className="note">Choisissez d’abord vos nuits en refuge, en gîte ou en camping.</p>;
  const { prix, resteAPayer } = resumer(liste);
  return (
    <>
      <ul className="liste">{liste.map((n) => <Ligne key={n.poi.id} n={n} rando={rando} surModifier={surModifier} />)}</ul>
      {prix > 0 && <p><strong>Total : {euros(prix)}</strong>{resteAPayer > 0 ? `, dont ${euros(resteAPayer)} à payer` : ', tout est payé'}</p>}
      <p className="note">L’appli ne réserve rien : elle garde ce que vous notez, sur ce téléphone et dans la sauvegarde, jamais dans une rando partagée.</p>
    </>
  );
}
