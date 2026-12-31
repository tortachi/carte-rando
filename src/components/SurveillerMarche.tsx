// En marche : temps de pause, demi-tour avant la nuit, rappels de boire et manger, alerte si l'on ne bouge plus, batterie.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Suivi } from '../hooks/useSuivi';
import { alerter } from '../lib/alertes';
import { lienSms } from '../lib/secours';
import { batterieDans, heureDemiTour, rappelsDus, surPlaceDepuis, type Charge, type Rappel } from '../lib/marche';
import { formaterDuree, formaterHeure } from '../lib/temps';
import { dire } from '../lib/voix';
import type { Randonnee, Reglages } from '../types';

interface Batterie extends EventTarget { level: number; charging: boolean }
const PAUSE_MS = 3 * 60_000;
const TEXTES: Record<Rappel, string> = { boire: 'Pensez à boire quelques gorgées.', manger: 'Deux heures de marche : mangez un peu.' };

interface Props {
  rando: Randonnee;
  suivi: Suivi;
  reglages: Reglages;
  /** Heures de marche jusqu'au but du jour, pour la batterie. */
  heuresBut: number;
  surReglages: (r: Reglages) => void;
}

export default function SurveillerMarche({ rando, suivi, reglages, heuresBut, surReglages }: Props) {
  const [maintenant, setMaintenant] = useState(Date.now);
  useEffect(() => {
    const m = setInterval(() => setMaintenant(Date.now()), 15_000);
    return () => clearInterval(m);
  }, []);
  const { actif, releve, marchee } = suivi;
  const depuis = useMemo(() => (actif && releve ? surPlaceDepuis(marchee, { date: releve.date, position: releve.position }) : null), [actif, releve, marchee]);
  // Une position vieille ne dit pas si l'on bouge.
  const arret = depuis !== null && releve && maintenant - releve.recu < 90_000 ? maintenant - depuis : 0;

  // Boire et manger
  const derniers = useRef<Record<Rappel, number>>({ boire: Date.now(), manger: Date.now() });
  const [rappel, setRappel] = useState<Rappel | null>(null);
  useEffect(() => {
    if (!actif || !reglages.rappels) {
      derniers.current = { boire: maintenant, manger: maintenant };
      return;
    }
    const [du] = rappelsDus(maintenant, derniers.current);
    if (!du) return;
    derniers.current = { ...derniers.current, boire: maintenant, ...(du === 'manger' ? { manger: maintenant } : {}) };
    setRappel(du);
    alerter(reglages);
    if (reglages.voix) dire(TEXTES[du]);
  }, [maintenant, actif, reglages]);

  // Sans mouvement
  const prevenu = useRef<number | null>(null);
  const immobile = actif && reglages.immobileMin > 0 && arret >= reglages.immobileMin * 60_000;
  const [rassure, setRassure] = useState<number | null>(null);
  useEffect(() => {
    if (!immobile || rassure === depuis) return;
    // Une alerte par minute tant que personne ne répond.
    if (prevenu.current !== null && maintenant - prevenu.current < 60_000) return;
    prevenu.current = maintenant;
    alerter(reglages);
    if (reglages.voix) dire('Vous ne bougez plus. Tout va bien ?', true);
  }, [immobile, rassure, depuis, maintenant, reglages]);

  // Batterie : le navigateur ne la donne que sur Android.
  const [charges, setCharges] = useState<Charge[]>([]);
  useEffect(() => {
    const lire = (navigator as { getBattery?: () => Promise<Batterie> }).getBattery;
    if (!actif || !lire) return;
    let b: Batterie | undefined;
    const noter = () => b && setCharges((c) => (b!.charging ? [{ date: Date.now(), niveau: b!.level }] : [...c, { date: Date.now(), niveau: b!.level }]));
    let fini = false;
    void lire.call(navigator).then((x) => {
      if (fini) return;
      b = x;
      noter();
      b.addEventListener('levelchange', noter);
      b.addEventListener('chargingchange', noter);
    }).catch(() => {});
    return () => {
      fini = true;
      b?.removeEventListener('levelchange', noter);
      b?.removeEventListener('chargingchange', noter);
      setCharges([]);
    };
  }, [actif]);
  const reste = batterieDans(charges, heuresBut * 1.25);

  const retour = heureDemiTour(rando.profil, suivi.d, rando.ligne[0]!, reglages, new Date(maintenant));
  const tard = retour && retour.limite.getTime() < maintenant;
  return (
    <>
      {immobile && rassure !== depuis && (
        <div className="alerte" role="alert">
          <p>Vous ne bougez plus depuis {Math.round(arret / 60_000)} min. Tout va bien ?</p>
          <div className="ligne">
            <button type="button" className="btn main" onClick={() => setRassure(depuis)}>Oui, tout va bien</button>
            <a className="btn urgence" href="tel:112">Appeler le 112</a>
            {releve && <a className="btn" href={lienSms('', `J'ai besoin d'aide. Je suis ici : https://www.openstreetmap.org/?mlat=${releve.position[1].toFixed(5)}&mlon=${releve.position[0].toFixed(5)}`)}>SMS à un proche</a>}
          </div>
        </div>
      )}
      {rappel && <p className="alerte" role="status">{rappel === 'boire' ? '💧' : '🥜'} {TEXTES[rappel]} <button type="button" className="btn" onClick={() => setRappel(null)}>Fait</button></p>}
      {arret >= PAUSE_MS && <p className="note" role="timer">En pause depuis {Math.floor(arret / 60_000)} min.</p>}
      {retour && (
        <p className={tard ? 'alerte' : 'note'}>
          {tard
            ? `⚠ Revenir au départ par le même chemin finirait de nuit (${formaterDuree(retour.heures)} de marche).`
            : `Pour revenir au départ avant la nuit : demi-tour d’ici ${formaterHeure(retour.limite)} au plus tard, pauses comprises.`}
        </p>
      )}
      {reste !== null && <p className={reste < 0.15 ? 'alerte' : 'note'}>{reste < 0.15 ? '⚠ ' : ''}Batterie à l’arrivée : environ {Math.round(reste * 100)} %.{reste < 0.15 && ' Baissez la luminosité, coupez les données ou passez en mode poche.'}</p>}
      <details className="fiche">
        <summary>Rappels et alerte sans mouvement</summary>
        <label className="coche"><input type="checkbox" checked={reglages.rappels} onChange={(e) => surReglages({ ...reglages, rappels: e.target.checked })} />Boire toutes les 30 min, manger toutes les 2 h</label>
        <label>Alerte si je ne bouge plus
          <select value={reglages.immobileMin} onChange={(e) => surReglages({ ...reglages, immobileMin: Number(e.target.value) })}>
            <option value={0}>Jamais</option><option value={20}>Après 20 min</option><option value={40}>Après 40 min</option><option value={60}>Après 1 h</option>
          </select>
        </label>
        <p className="note">Le téléphone sonne pour vous ou ceux qui sont là. Il ne prévient personne tout seul.</p>
      </details>
    </>
  );
}
