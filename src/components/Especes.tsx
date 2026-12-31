// Argent liquide à prévoir d'un distributeur à l'autre, et dernière pharmacie avant longtemps.
import { useMemo } from 'react';
import { derniereOccasion, especes, type Derniere } from '../lib/especes';
import { longueur } from '../lib/geo';
import { direHoraires } from '../lib/ravitaillement';
import { euros } from '../lib/reservations';
import { formaterDistance } from '../lib/temps';
import type { Randonnee, Reglages, Service } from '../types';

const km = (s: Service) => `km ${(s.d / 1000).toFixed(1).replace('.', ',')}${s.ecart > 100 ? `, à ${Math.round(s.ecart / 10) * 10} m du parcours` : ''}`;
const direDerniere = (quoi: string, d: Derniere | null) =>
  !d ? null : d.lieu ? <p><strong>{quoi}</strong> : {d.lieu.nom}, {km(d.lieu)}. Ensuite, aucun connu pendant {formaterDistance(d.puis)}.</p> : <p><strong>{quoi}</strong> : aucun connu avant {formaterDistance(d.puis)}. Prévoyez avant de partir.</p>;

export default function Especes({ rando, reglages }: { rando: Randonnee; reglages: Reglages }) {
  const total = longueur(rando.ligne);
  const trajets = useMemo(() => especes(rando, reglages), [rando, reglages]);
  const { services } = rando;
  if (!services) return null;
  return (
    <div id="prep-argent">
      <details className="fiche">
        <summary>💶 Argent et pharmacie</summary>
        {trajets.map((t) => (
          <p key={t.de}>
            {t.ou ? `Au distributeur ${t.ou.nom}, ${km(t.ou)}` : 'En partant'} : <strong>{t.prix > 0 ? `${euros(t.prix)} en espèces` : 'des espèces'}</strong> pour vos nuits
            {t.a < total ? ` jusqu’au km ${Math.round(t.a / 1000)}` : ' jusqu’à l’arrivée'}.{t.sansPrix.length > 0 && ` Prix à demander : ${[...new Set(t.sansPrix)].join(', ')}.`}
          </p>
        ))}
        {rando.nuits.length > 0 && <p className="note">Compté d’après « Mes réservations » : notez-y les prix, et cochez « Prend la carte » quand c’est le cas. Repas et boissons en plus.</p>}
        {direDerniere('Dernier distributeur', derniereOccasion(services, 'distributeur', total))}
        {direDerniere('Dernière pharmacie', derniereOccasion(services, 'pharmacie', total))}
        {services.length > 0 && (
          <ul className="liste">
            {services.map((s) => <li key={`${s.id}/${s.d}`}>{s.type === 'pharmacie' ? '💊' : '🏧'} {s.nom}<small>{km(s)}{s.horaires && ` · ${direHoraires(s.horaires)}`}</small></li>)}
          </ul>
        )}
        <p className="note">© Les contributeurs d’OpenStreetMap (ODbL), à moins de 1 km du parcours. Un distributeur peut être vide ou retiré : n’attendez pas le dernier.</p>
      </details>
    </div>
  );
}
