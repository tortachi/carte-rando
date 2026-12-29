// En rando, sans réseau : alerte hors tracé, temps restant, position.
import { useEffect, useMemo, useState } from 'react';
import type { Suivi } from '../hooks/useSuivi';
import { lireJournal } from '../lib/db';
import { longueur } from '../lib/geo';
import { ecrireGpx, telechargerFichier } from '../lib/gpx';
import { coucherSoleil, formaterDistance, formaterDuree, tempsRestant } from '../lib/temps';
import type { Randonnee, Reglages } from '../types';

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
  useEffect(() => {
    const minuterie = setInterval(() => setTic((n) => n + 1), 60_000);
    return () => clearInterval(minuterie);
  }, []);

  const total = useMemo(() => longueur(rando.ligne), [rando.ligne]);
  const devant = rando.pois.filter((p) => p.d > suivi.d + 50 && p.d < total - 50);
  const refuge = devant.find((p) => p.type === 'refuge');
  const soir = devant.find((p) => rando.nuits.includes(p.id));
  const eau = devant.find((p) => p.type === 'eau');
  const buts = [
    refuge && { titre: 'Prochain refuge', nom: refuge.nom, d: refuge.d },
    soir && soir !== refuge && { titre: 'Ce soir', nom: soir.nom, d: soir.d },
    { titre: 'Fin de la rando', nom: 'Arrivée', d: total },
  ].filter((b): b is { titre: string; nom: string; d: number } => Boolean(b));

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
      </div>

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
          </section>
        );
      })}
      {eau && <p>💧 {eau.nom} dans {formaterDistance(eau.d - suivi.d)} (débit non garanti).</p>}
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
