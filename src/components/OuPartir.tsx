// « Où partir ? » : un mois, un nombre de jours, et les randos des massifs classées.
import Icone from './Icone';
import { useEffect, useMemo, useState } from 'react';
import { lireCatalogue, type Catalogue } from '../lib/catalogue';
import { noter } from '../lib/erreurs';
import type { Acces } from '../lib/fiche';
import { MASSIFS } from '../lib/massifs';
import { bonsMois, departDuMois, direMois, nomMois, suggerer, tropLongs, type Suggestion } from '../lib/ouPartir';
import type { Resultat } from '../lib/sources/ign';
import { formaterDistance, formaterDuree } from '../lib/temps';
import type { Reglages } from '../types';

export interface Portion {
  de: Acces;
  a: Acces;
  depart?: string | undefined;
}

interface Props {
  reglages: Reglages;
  surReglages: (r: Reglages) => void;
  surOuvrir: (r: Resultat, p: Portion) => void;
}

const LIEUX = new Map(MASSIFS.flatMap((m) => m.itineraires.map((r) => [r.id, { massif: m.nom, r }] as const)));
const DEPUIS = Object.fromEntries(MASSIFS.flatMap((m) => m.itineraires.flatMap((r) => (r.depuisKm ? [[r.id, r.depuisKm]] : []))));
const VERDICTS: Record<Suggestion['verdict'], string> = { bon: '✅ Bonne période', prudence: '⚠ Prudence', deconseille: '⛔ Déconseillé' };
const MONTRES = 5;

/** « 🚆 Gare de Culoz à 1,3 km » */
export const direAcces = (a: Acces): string => {
  const signe = { train: '🚆', car: '🚌', bateau: '⛴️', bout: '📍' }[a.type];
  if (a.type === 'bout') return `${signe} ${a.nom.toLowerCase()} de l’itinéraire, ni gare ni car connu à côté`;
  return `${signe} ${a.nom}${a.type === 'car' && !/^gare/i.test(a.nom) ? ', arrêt de car' : ''}${a.ecart > 300 ? ` à ${formaterDistance(a.ecart)}` : ''}`;
};

function Carte({ s, catalogue, mois, reglages, surOuvrir }: { s: Suggestion; catalogue: Catalogue; mois: number } & Pick<Props, 'reglages' | 'surOuvrir'>) {
  const { massif, r } = LIEUX.get(s.id)!;
  const f = catalogue.fiches[s.id]!;
  const { morceau: m, climat: c } = s;
  const bons = useMemo(() => bonsMois(f, m), [f, m]);
  const raisons = [
    ...(c && c.neige >= 10 ? [`neige au sol ${c.neige} jours sur 100 à ${m.haut} m`] : []),
    ...(s.cyclones ? ['saison des cyclones'] : []), ...(s.humide ? ['pluie presque tous les jours'] : []),
  ];
  return (
    <li>
      <strong>{massif} : {r.nom}</strong>
      <small>
        {s.entier ? 'En entier' : `Du km ${Math.round(m.de.d / 1000)} au km ${Math.round(m.a.d / 1000)}`} · {formaterDistance(m.a.d - m.de.d)} · + {m.plus} m · {m.jours} jour{m.jours > 1 ? 's' : ''} de {formaterDuree(m.heures / m.jours)} environ
      </small>
      <small className={s.verdict === 'bon' ? undefined : 'trop'}>{VERDICTS[s.verdict]}{raisons.length ? ` : ${raisons.join(', ')}` : ''}</small>
      {c && <small>De {c.tmin} °C la nuit en haut à {c.tmax} °C le jour en bas · pluie {Math.round(c.pluie * 0.3)} jours par mois</small>}
      {s.parJour < reglages.heuresParJour - 0.1 && <small>Jours courts : {formaterDuree(s.parJour)} de marche au plus.</small>}
      <small>Départ : {direAcces(m.de)}</small>
      <small>{f.boucle && s.entier ? 'Boucle : retour au même endroit' : `Arrivée : ${direAcces(m.a)}`}</small>
      {reglages.tente && s.tenteInterdite > 0.05 && <small className="trop">⛺ Tente interdite sur {Math.round(s.tenteInterdite * 100)} % du parcours, d’après les règles connues</small>}
      <small className="note">Meilleurs mois : {direMois(bons)}</small>
      <button type="button" className="btn" onClick={() => surOuvrir(r, { de: m.de, a: m.a, depart: departDuMois(mois) })}>Voir ce parcours</button>
    </li>
  );
}

export default function OuPartir({ reglages, surReglages, surOuvrir }: Props) {
  const [ouvert, setOuvert] = useState(false);
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [panne, setPanne] = useState(false);
  const [mois, setMois] = useState(() => new Date().getMonth());
  const [jours, setJours] = useState(4);
  const [tout, setTout] = useState(false);
  useEffect(() => {
    if (ouvert) void lireCatalogue().then((c) => {
      setCatalogue(c);
      setPanne(false);
    }, (e) => {
      noter('catalogue des randos', e);
      setPanne(true);
    });
  }, [ouvert]);
  const liste = useMemo(() => (catalogue ? suggerer(catalogue.fiches, { mois, jours, reglages }, DEPUIS) : []), [catalogue, mois, jours, reglages]);
  const longs = useMemo(() => (catalogue ? tropLongs(catalogue.fiches, { mois, jours, reglages }, DEPUIS) : []), [catalogue, mois, jours, reglages]);
  const bons = liste.filter((s) => s.verdict !== 'deconseille').length;
  return (
    <details className="fiche" onToggle={(e) => e.target === e.currentTarget && setOuvert(e.currentTarget.open)}>
      <summary><Icone nom="boussole" />Où partir ?</summary>
      <div className="ligne">
        <label>Mois{' '}
          <select value={mois} onChange={(e) => { setMois(Number(e.target.value)); setTout(false); }}>
            {Array.from({ length: 12 }, (_, m) => <option key={m} value={m}>{nomMois(m)}</option>)}
          </select>
        </label>
        <label>Jours de marche{' '}
          <select value={jours} onChange={(e) => { setJours(Number(e.target.value)); setTout(false); }}>
            {Array.from({ length: 14 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
          </select>
        </label>
      </div>
      <label className="coche"><input type="checkbox" checked={reglages.tente} onChange={(e) => surReglages({ ...reglages, tente: e.target.checked })} /><span>⛺ Je dors sous la tente</span></label>
      {panne && <p className="alerte">Liste indisponible. Rechargez l’appli avec du réseau.</p>}
      {catalogue && liste.length > 0 && bons === 0 && <p className="alerte">Rien de bien ce mois-ci pour cette durée : la neige couvre les hauteurs de tous ces parcours. Essayez un autre mois.</p>}
      {catalogue && (
        <>
          <ul className="liste idees">{liste.slice(0, tout ? undefined : MONTRES).map((s) => <Carte key={s.id} s={s} catalogue={catalogue} mois={mois} reglages={reglages} surOuvrir={surOuvrir} />)}</ul>
          {!tout && liste.length > MONTRES && <button type="button" className="btn" onClick={() => setTout(true)}>Voir les {liste.length - MONTRES} autres</button>}
          {longs.length > 0 && <p className="note">Trop longs pour {jours} jour{jours > 1 ? 's' : ''}, faute de gare ou de car connu pour couper : {longs.map((l) => `${LIEUX.get(l.id)!.r.nom} (${l.jours} j)`).join(', ')}.</p>}
          <p className="note">
            Classement calculé par l’appli : neige, pluie, froid, durée, accès sans voiture{reglages.tente ? ', règles pour la tente' : ''}. Journées de {String(reglages.heuresParJour).replace('.', ',')} h de marche au plus, sans les pauses.
            Climat moyen de {catalogue.annees[0]} à {catalogue.annees[1]} (Open-Meteo, CC BY 4.0) ; la neige est une estimation, un hiver peut être très différent : regardez le bulletin et la météo avant de partir.
            {!reglages.tente && ' Beaucoup de refuges gardés n’ouvrent que de mi-juin à mi-septembre.'} Horaires des trains et cars à vérifier.
          </p>
        </>
      )}
    </details>
  );
}
