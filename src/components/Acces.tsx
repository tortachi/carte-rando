// Venir et repartir en train ou en car : gares près des deux bouts, et ce que l'on croise en chemin.
import { memo } from 'react';
import GareAGare from './GareAGare';
import { lienTrajets, quitterGare, rejoindreGare } from '../lib/correspondance';
import { formaterJour } from '../lib/dates';
import { direDesserte, sansTrain } from '../lib/desserte';
import { distance } from '../lib/geo';
import { SIGNES_TRANSPORT } from '../lib/calques';
import { formaterDistance, formaterDuree } from '../lib/temps';
import type { Randonnee, Reglages, Transport } from '../types';

const km = (m: number) => (m / 1000).toFixed(1).replace('.', ',');

function Acces({ rando, reglages, total, surCreer }: { rando: Randonnee; reglages: Reglages; total: number; surCreer: (r: Randonnee) => Promise<void> }) {
  const { gares, arrets } = rando;
  if (!gares && !arrets) return null;
  // À l'étranger, la même gare peut être lue près d'un bout et au bord du chemin.
  const toutes = [...(gares ?? []), ...(arrets ?? []).filter((a) => !gares?.some((g) => g.id === a.id))];
  const periode = gares?.find((g) => g.desserte)?.desserte;
  const boucle = distance(rando.ligne[0]!, rando.ligne.at(-1)!) < 1000;
  /** Une boucle se finit là où elle commence : les deux heures comptent. */
  const hms = (h: string) => h.replace(/^0/, '').replace(':', ' h ');
  const Heures = ({ pied, fin }: { pied: number; fin: boolean }) => {
    const tot = !fin && quitterGare(rando, pied, reglages);
    const retour = (fin || boucle) && rejoindreGare(rando, pied, reglages);
    return (
      <small>
        {tot && `Quittez la gare vers ${hms(tot)} pour commencer à ${hms(rando.heureDepart ?? '08:00')}. `}
        {!fin && !tot && 'Trop loin pour commencer à l’heure prévue le jour même. '}
        {retour ? `Retour à la gare vers ${hms(retour.heure)} ${rando.depart ? `le ${formaterJour(retour.date)}` : 'le dernier jour'}, pauses comprises.` : (fin || boucle) && (rando.nuits.length ? 'Dernière étape trop longue pour rejoindre la gare le jour même.' : 'Choisissez vos nuits pour connaître l’heure du retour.')}
      </small>
    );
  };
  const Trajets = ({ t, fin }: { t: Transport; fin: boolean }) => (
    <small>
      Horaires sur Google Maps :{!fin && <>{' '}<a href={lienTrajets(t, 'aller')} target="_blank" rel="noopener noreferrer">venir</a></>}{!fin && boucle && ' ·'}{(fin || boucle) && <>{' '}<a href={lienTrajets(t, 'retour')} target="_blank" rel="noopener noreferrer">repartir</a></>}
    </small>
  );
  const bout = (cle: 'depart' | 'arrivee', d: number) => {
    const proches = toutes.filter((g) => g[cle]).sort((a, b) => Number(sansTrain(a)) - Number(sansTrain(b)) || a[cle]!.vol - b[cle]!.vol);
    const cars = (arrets ?? []).filter((a) => a.type === 'car' && Math.abs(a.d - d) < 1500).slice(0, 3);
    return (
      <>
        {proches.map((g) => {
          const { vol, pied, nonCalcule } = g[cle]!;
          return (
            <li key={g.id}>
              <strong>{SIGNES_TRANSPORT[g.type]} {g.nom}</strong>
              <small>{pied !== undefined ? `à ${formaterDistance(pied)} à pied, environ ${formaterDuree(pied / 1000 / reglages.vitesseKmh)} sans compter les montées` : `à ${formaterDistance(vol)} à vol d’oiseau : ${nonCalcule ? 'chemin à pied pas calculé' : 'à rejoindre autrement qu’à pied'}`}{g.saisonnier && ' · trains en saison seulement'}</small>
              {g.desserte && <small>{direDesserte(g.desserte)}</small>}
              {pied !== undefined && <Heures pied={pied} fin={cle === 'arrivee'} />}
              <Trajets t={g} fin={cle === 'arrivee'} />
            </li>
          );
        })}
        {cars.map((a) => <li key={a.id}><strong>🚌 {a.nom}</strong><small>arrêt de car à {Math.round(a.ecart / 10) * 10} m du parcours</small><Trajets t={a} fin={cle === 'arrivee'} /></li>)}
        {proches.length + cars.length === 0 && <li className="note">{gares ? 'Aucune gare de train connue à moins de 45 km' : 'Gares pas encore lues'}, {arrets ? 'ni' : 'et'} arrêt de car {arrets ? 'au bord du parcours' : 'pas encore lu'}.</li>}
      </>
    );
  };
  const enChemin = toutes.filter((g) => !g.depart && !g.arrivee && !(g.type === 'car' && (g.d < 1500 || g.d > total - 1500)));
  const ligne = (g: Transport) => <li key={g.id}><strong>{SIGNES_TRANSPORT[g.type]} {g.nom}</strong><small>km {km(g.d)} · à {formaterDistance(g.ecart)} du parcours{g.saisonnier && ' · en saison seulement'}</small>{g.desserte && <small>{direDesserte(g.desserte)}</small>}</li>;
  return (
    <details className="fiche">
      <summary>🚆 Venir en train ou en car</summary>
      <h4>{boucle ? 'Départ et arrivée' : 'Départ'}</h4>
      <ul className="liste">{bout('depart', 0)}</ul>
      {!boucle && <><h4>Arrivée</h4><ul className="liste">{bout('arrivee', total)}</ul></>}
      <GareAGare rando={rando} surCreer={surCreer} />
      {enChemin.length > 0 && (
        <details className="fiche">
          <summary>En chemin, pour couper ou abandonner ({enChemin.length})</summary>
          <ul className="liste">{enChemin.map(ligne)}</ul>
        </details>
      )}
      {!arrets && <p className="note">Arrêts de car pas encore lus : touchez « Actualiser les données ».</p>}
      <p className="note">
        {periode && `Nombre de trains : horaires SNCF du ${formaterJour(periode.du)} au ${formaterJour(periode.au)} ; il change selon la saison. `}Beaucoup de cars ne roulent qu’en saison ou les jours d’école.
        Vérifiez l’aller et le retour avant de réserver. Sources : IGN BD TOPO, horaires SNCF (ODbL), © les contributeurs d’OpenStreetMap (ODbL).
      </p>
    </details>
  );
}

export default memo(Acces);
