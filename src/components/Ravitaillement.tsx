// Commerces et repas le long du parcours, village par village.
import { memo } from 'react';
import { formaterJour } from '../lib/dates';
import { direHoraires, haltes, plusLongSansCourses, SIGNES } from '../lib/ravitaillement';
import { formaterDistance } from '../lib/temps';
import type { Commerce } from '../types';

const km = (m: number) => (m / 1000).toFixed(1).replace('.', ',');

export function LigneCommerce({ c }: { c: Commerce }) {
  return (
    <>
      <strong>{SIGNES[c.type]} {c.nom}</strong>
      <small>{c.nature} · km {km(c.d)} · à {Math.round(c.ecart / 10) * 10} m du parcours</small>
      <small>{c.horaires ? direHoraires(c.horaires) : 'horaires inconnus'}{c.majLe && ` · fiche du ${formaterJour(c.majLe)} ${c.majLe.slice(0, 4)}`}</small>
      {c.tel && <a className="btn" href={`tel:${c.tel.replace(/[^+\d]/g, '')}`}>Appeler {c.tel}</a>}
    </>
  );
}

function Ravitaillement({ commerces, total }: { commerces: Commerce[]; total: number }) {
  const vide = plusLongSansCourses(commerces, total);
  const magasins = commerces.filter((c) => c.type !== 'repas').length;
  return (
    <details className="fiche">
      <summary>🛒 Ravitaillement {commerces.length ? `(${commerces.length})` : ': rien de connu à moins de 1 km'}</summary>
      {magasins > 0
        ? <p>Plus long trajet sans magasin connu : <strong>{formaterDistance(vide.a - vide.de)}</strong>, du km {km(vide.de)} au km {km(vide.a)}.</p>
        : <p className="alerte">Aucun magasin connu à moins de 1 km : emportez toute votre nourriture ou réservez vos repas.</p>}
      {haltes(commerces).map((h) => (
        <details key={h.de} className="fiche">
          <summary>km {km(h.de)}{h.a - h.de > 100 && ` à ${km(h.a)}`} : {(['courses', 'pain', 'repas'] as const).flatMap((t) => {
            const n = h.commerces.filter((c) => c.type === t).length;
            return n ? [`${SIGNES[t]} ${n}`] : [];
          }).join(' · ')}</summary>
          <ul className="liste">{h.commerces.map((c) => <li key={c.id}><LigneCommerce c={c} /></li>)}</ul>
        </details>
      ))}
      <p className="note">© Les contributeurs d’OpenStreetMap (ODbL). Un commerce a pu fermer ou changer d’horaires depuis sa fiche : appelez, surtout hors saison.</p>
    </details>
  );
}

export default memo(Ravitaillement);
