// En rando, sans réseau : alerte hors tracé, temps restant, position.
import { useEffect, useMemo, useState } from 'react';
import type { Suivi } from '../hooks/useSuivi';
import { ajouterJours, aujourdHui, formaterInstant } from '../lib/dates';
import { lireJournal } from '../lib/db';
import { longueur } from '../lib/geo';
import { ecrireGpx, telechargerFichier } from '../lib/gpx';
import { meteoEtape } from '../lib/meteo';
import { coucherSoleil, formaterDistance, formaterDuree, tempsRestant } from '../lib/temps';
import type { PoiSurTrace, Randonnee, Reglages } from '../types';
import FicheRefuge from './FicheRefuge';
import LigneMeteo from './LigneMeteo';
import ModePoche from './ModePoche';
import Profil from './Profil';

interface Props {
  rando: Randonnee;
  suivi: Suivi;
  reglages: Reglages;
  surReglages: (r: Reglages) => void;
  suivre: boolean;
  surRecentrer: () => void;
}

const heure = (d: Date) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

export default function Navigation({ rando, suivi, reglages, surReglages, suivre, surRecentrer }: Props) {
  // Les heures d'arrivée avancent même sans nouveau relevé.
  const [, setTic] = useState(0);
  const [poche, setPoche] = useState(false);
  useEffect(() => {
    const minuterie = setInterval(() => setTic((n) => n + 1), 20_000);
    return () => clearInterval(minuterie);
  }, []);

  const total = useMemo(() => longueur(rando.ligne), [rando.ligne]);
  const devant = rando.pois.filter((p) => p.d > suivi.d + 50 && p.d < total - 50);
  const refuge = devant.find((p) => p.type === 'refuge');
  const soir = devant.find((p) => rando.nuits.includes(p.id));
  const eau = devant.find((p) => p.type === 'eau');
  const buts = [
    refuge && { titre: 'Prochain refuge', nom: refuge.nom, d: refuge.d, poi: refuge },
    soir && soir !== refuge && { titre: 'Ce soir', nom: soir.nom, d: soir.d, poi: soir },
    { titre: 'Fin de la rando', nom: 'Arrivée', d: total, poi: undefined },
  ].filter((b): b is { titre: string; nom: string; d: number; poi: PoiSurTrace | undefined } => Boolean(b));

  // Météo de ce qui reste à marcher aujourd'hui, puis de l'étape de demain.
  const jour = aujourdHui();
  const apres = devant.filter((p) => rando.nuits.includes(p.id))[1];
  const meteo = [
    { titre: 'Aujourd’hui', prevision: meteoEtape(rando.meteo, jour, suivi.d, soir?.d ?? total) },
    ...(soir ? [{ titre: 'Demain', prevision: meteoEtape(rando.meteo, ajouterJours(jour, 1), soir.d, apres?.d ?? total) }] : []),
  ];

  const prochain = soir ?? refuge;
  const enPoche = tempsRestant(rando.profil, suivi.d, prochain?.d ?? total, reglages);

  const bandeau = suivi.hors
    ? `⚠ Hors du tracé : ${Math.round(suivi.ecart ?? 0)} m`
    : suivi.message ||
      (!suivi.actif ? 'GPS arrêté. Touchez la carte pour vous situer.' : `Sur le tracé (précision ${Math.round(suivi.releve?.precision ?? 0)} m).`);

  const nombre = (cle: 'vitesseKmh' | 'monteeMh' | 'seuilM', libelle: string, min: number, max: number, pas: number) => (
    <label>
      {libelle}
      <input type="number" min={min} max={max} step={pas} defaultValue={reglages[cle]}
        onBlur={(e) => {
          const v = Number(e.target.value);
          if (v >= min && v <= max) surReglages({ ...reglages, [cle]: v });
          else e.target.value = String(reglages[cle]);
        }} />
    </label>
  );

  return (
    <div className="volet">
      <p className={suivi.hors ? 'bandeau hors' : 'bandeau'} role={suivi.hors ? 'alert' : 'status'}>{bandeau}</p>
      {!rando.cartes && <p className="alerte">⚠ Cartes hors ligne incomplètes : sans réseau, la carte aura des trous. Téléchargez-les dans « Préparer ».</p>}
      <div className="ligne">
        <button type="button" className="btn main" aria-pressed={suivi.actif} onClick={suivi.actif ? suivi.arreter : suivi.demarrer}>
          {suivi.actif ? 'Arrêter le GPS' : 'Démarrer le GPS'}
        </button>
        {suivi.actif && !suivre && <button type="button" className="btn" onClick={surRecentrer}>Recentrer</button>}
        <button type="button" className="btn" onClick={() => { if (!suivi.actif) suivi.demarrer(); setPoche(true); }}>Mode poche</button>
      </div>
      {poche && <ModePoche suivi={suivi} but={{ nom: prochain?.nom ?? 'Arrivée', ...enPoche }} surSortir={() => setPoche(false)} />}

      {buts.map((b) => {
        const t = tempsRestant(rando.profil, suivi.d, b.d, reglages);
        const arrivee = new Date(Date.now() + t.heures * 3_600_000);
        const coucher = coucherSoleil(rando.ligne[0]!, new Date());
        const longue = t.heures > 12;
        const tard = !longue && coucher !== null && arrivee > coucher;
        return (
          <section key={b.titre} className={tard ? 'but tard' : 'but'} aria-label={b.titre}>
            <small>{b.titre}</small>
            <strong>{b.nom}</strong>
            <p className="temps">{formaterDuree(t.heures)} <span>{longue ? 'sur plusieurs jours' : `arrivée vers ${heure(arrivee)}`}</span></p>
            <p>{formaterDistance(t.metres)}{t.reliefConnu ? ` · + ${t.plus} m · − ${t.moins} m` : ' · relief inconnu'}</p>
            {tard && <p>⚠ Après le coucher du soleil ({heure(coucher)}).</p>}
            {b.poi && <FicheRefuge poi={b.poi} />}
          </section>
        );
      })}
      {eau && (
        <>
          <p>💧 {eau.nom} dans {formaterDistance(eau.d - suivi.d)} (débit non garanti).</p>
          <FicheRefuge poi={eau} />
        </>
      )}
      <Profil profil={rando.profil} position={suivi.d} />
      {rando.meteo ? (
        <section className="but" aria-label="Météo">
          {meteo.map((m) => (
            <div key={m.titre}>
              <small>{m.titre}</small>
              {m.prevision ? <LigneMeteo prevision={m.prevision} /> : <p className="note">Pas de prévision enregistrée.</p>}
            </div>
          ))}
          <p className="note">Prévision du {formaterInstant(rando.meteo.releveLe)} · Open-Meteo.com</p>
        </section>
      ) : (
        <p className="note">Aucune météo enregistrée : actualisez dans « Préparer » avant de partir.</p>
      )}
      <p className="note">Parcouru : {formaterDistance(suivi.d)} sur {formaterDistance(total)}. Temps sans les pauses. L’écran doit rester allumé.</p>

      <details>
        <summary>Réglages</summary>
        <div className="reglages">
          {nombre('vitesseKmh', 'Vitesse à plat (km/h)', 1, 8, 0.5)}
          {nombre('monteeMh', 'Montée (m par heure)', 100, 1500, 50)}
          {nombre('seuilM', 'Alerte hors tracé (m)', 10, 500, 5)}
          <label className="coche"><input type="checkbox" checked={reglages.son} onChange={(e) => surReglages({ ...reglages, son: e.target.checked })} />Son</label>
          <label className="coche"><input type="checkbox" checked={reglages.vibration} onChange={(e) => surReglages({ ...reglages, vibration: e.target.checked })} />Vibration (pas sur iPhone)</label>
          <p className="note">Un nouveau seuil s’applique au prochain démarrage du GPS.</p>
          <button type="button" className="btn" onClick={async () => {
            const points = await lireJournal(rando.id);
            if (points.length) telechargerFichier('trace-reelle.gpx', ecrireGpx(`${rando.nom} (marché)`, [points.map((p) => p.position)]));
          }}>Exporter ma trace réelle</button>
        </div>
      </details>
    </div>
  );
}
