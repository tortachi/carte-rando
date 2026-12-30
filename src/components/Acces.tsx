// Venir et repartir en train ou en car : gares près des deux bouts, et ce que l'on croise en chemin.
import { memo } from 'react';
import GareAGare from './GareAGare';
import { distance } from '../lib/geo';
import { SIGNES_TRANSPORT } from '../lib/calques';
import { formaterDistance, formaterDuree } from '../lib/temps';
import type { Randonnee, Reglages, Transport } from '../types';

const km = (m: number) => (m / 1000).toFixed(1).replace('.', ',');

function Acces({ rando, reglages, total, surCreer }: { rando: Randonnee; reglages: Reglages; total: number; surCreer: (r: Randonnee) => Promise<void> }) {
  const { gares, arrets } = rando;
  if (!gares && !arrets) return null;
  const toutes = [...(gares ?? []), ...(arrets ?? [])];
  const boucle = distance(rando.ligne[0]!, rando.ligne.at(-1)!) < 1000;
  const bout = (cle: 'depart' | 'arrivee', d: number) => {
    const proches = toutes.filter((g) => g[cle]).sort((a, b) => a[cle]!.vol - b[cle]!.vol);
    const cars = (arrets ?? []).filter((a) => a.type === 'car' && Math.abs(a.d - d) < 1500).slice(0, 3);
    return (
      <>
        {proches.map((g) => {
          const { vol, pied } = g[cle]!;
          return (
            <li key={g.id}>
              <strong>{SIGNES_TRANSPORT[g.type]} {g.nom}</strong>
              <small>{pied !== undefined ? `à ${formaterDistance(pied)} à pied, environ ${formaterDuree(pied / 1000 / reglages.vitesseKmh)} sans compter les montées` : `à ${formaterDistance(vol)} à vol d’oiseau : à rejoindre autrement qu’à pied`}{g.saisonnier && ' · trains en saison seulement'}</small>
            </li>
          );
        })}
        {cars.map((a) => <li key={a.id}><strong>🚌 {a.nom}</strong><small>arrêt de car à {Math.round(a.ecart / 10) * 10} m du parcours</small></li>)}
        {proches.length + cars.length === 0 && <li className="note">Aucune gare de train connue à moins de 45 km, ni arrêt de car au bord du parcours.</li>}
      </>
    );
  };
  const enChemin = toutes.filter((g) => !g.depart && !g.arrivee && !(g.type === 'car' && (g.d < 1500 || g.d > total - 1500)));
  const ligne = (g: Transport) => <li key={g.id}><strong>{SIGNES_TRANSPORT[g.type]} {g.nom}</strong><small>km {km(g.d)} · à {formaterDistance(g.ecart)} du parcours{g.saisonnier && ' · en saison seulement'}</small></li>;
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
        L’appli connaît les gares et les arrêts, pas les horaires : certaines gares ne voient plus de train, et beaucoup de cars ne roulent qu’en saison ou les jours d’école.
        Vérifiez l’aller et le retour avant de réserver. Sources : IGN BD TOPO, © les contributeurs d’OpenStreetMap (ODbL).
      </p>
    </details>
  );
}

export default memo(Acces);
