// Panneau des calques : fond de carte et informations à montrer.
import Icone from './Icone';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CALQUES_PAR_DEFAUT, NOMS_FONDS, type CalqueId, type ChoixCalques, type FondId } from '../lib/calques';

interface Props {
  choix: ChoixCalques;
  surChoix: (c: ChoixCalques) => void;
  /** Calques qui ont quelque chose à montrer pour cette rando. */
  presents: Set<CalqueId>;
  /** Les sentiers balisés autour du tracé sont sur le téléphone. */
  balisesGardees: boolean;
}

const NOMS: [id: CalqueId, nom: string][] = [
  ['marche', '👣 Chemin parcouru'],
  ['refuges', '🏠 Refuges, gîtes, campings et eau'], ['commerces', '🛒 Ravitaillement'], ['transports', '🚆 Gares et arrêts de car'], ['eau', '💧 Eau (IGN)'], ['vue', '👁 Points de vue'], ['nature', '🏞 Nature à voir'], ['patrimoine', '🏛 Patrimoine'],
  ['passage', '⛰ Cols et sommets'], ['sorties', '↗ Échappatoires et plans B'], ['pentes', '⛰️ Pentes raides du parcours'], ['delicats', '🪜 Difficulté et passages délicats'], ['zones', '🛡️ Zones réglementées'], ['photos', '📷 Mes photos'], ['reperes', '📍 Mes repères'],
];

export default function Calques({ choix, surChoix, presents, balisesGardees }: Props) {
  const [ouvert, setOuvert] = useState(false);
  const bouton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!ouvert) return;
    const touche = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOuvert(false);
      bouton.current?.focus();
    };
    document.addEventListener('keydown', touche);
    return () => document.removeEventListener('keydown', touche);
  }, [ouvert]);

  const cocher = (id: CalqueId, oui: boolean) => surChoix({ ...choix, actifs: { ...choix.actifs, [id]: oui } });
  const caseA = (id: CalqueId, nom: ReactNode) => (
    <label key={id} className="coche"><input type="checkbox" checked={choix.actifs[id]} onChange={(e) => cocher(id, e.target.checked)} /><span>{nom}</span></label>
  );
  const surParcours = NOMS.filter(([id]) => presents.has(id));

  return (
    <>
      <button ref={bouton} type="button" className="btn" aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)}><Icone nom="calques" />Calques</button>
      {ouvert && (
        <div className="calques" role="dialog" aria-label="Calques de la carte">
          <div className="ligne"><strong>Calques</strong><button type="button" className="btn" onClick={() => { setOuvert(false); bouton.current?.focus(); }}>Fermer</button></div>
          <fieldset className="rayon">
            <legend>Fond de carte</legend>
            {(Object.keys(NOMS_FONDS) as FondId[]).map((id) => (
              <label key={id} className="coche">
                <input type="radio" name="fond" checked={choix.fond === id} onChange={() => surChoix({ ...choix, fond: id })} />
                <span>{NOMS_FONDS[id].nom}<small className="note"> {NOMS_FONDS[id].detail}{id !== 'plan' && ', avec réseau'}</small></span>
              </label>
            ))}
          </fieldset>
          <fieldset className="rayon">
            <legend>Par-dessus</legend>
            {caseA('sentiers', <>🥾 Sentiers balisés (GR, PR)<small className="note"> {balisesGardees ? 'sur le téléphone à moins de 2 km du tracé ; plus loin, avec réseau. Touchez-en un pour son nom' : 'avec réseau'}</small></>)}
            {caseA('relief', <>🏔️ Relief LiDAR<small className="note"> barres, ravins, vieux chemins</small></>)}
            {caseA('pentesIgn', <span className="legende-pentes">Pentes IGN <i>30°</i><i>35°</i><i>40°</i><i>45°</i></span>)}
            <p className="note">Relief et pentes sans réseau : à télécharger avec les cartes de la rando.</p>
          </fieldset>
          {surParcours.length > 0 && <fieldset className="rayon"><legend>Sur mon parcours</legend>{surParcours.map(([id, nom]) => caseA(id, nom))}<p className="note">Vus de loin, les repères qui se chevauchent se cachent : zoomez pour tous les voir.</p></fieldset>}
          <button type="button" className="btn" onClick={() => surChoix(CALQUES_PAR_DEFAUT)}>Remettre par défaut</button>
        </div>
      )}
    </>
  );
}
