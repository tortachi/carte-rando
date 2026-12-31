// Secours, suite : signal lumineux et sonore, position en UTM et en QR code, fiche médicale et premiers gestes, sans réseau.
import { useEffect, useRef, useState } from 'react';
import { useDivers } from '../hooks/useDivers';
import { useEcranAllume } from '../hooks/useEcranAllume';
import { CHAMPS_FICHE } from '../lib/divers';
import { qrSvg } from '../lib/qr';
import { direUtm } from '../lib/utm';
import type { Position } from '../types';

/** Une minute de signaux, une minute de pause ; moins de trois éclairs par seconde, qui peuvent déclencher une crise d'épilepsie. */
const TOUR_S = 120;
const ECART_S = 10;
const DUREE_S = 1.5;

function Signal({ surFermer }: { surFermer: () => void }) {
  const [t, setT] = useState(0);
  const volume = useRef<GainNode | null>(null);
  useEcranAllume(true);
  useEffect(() => {
    const debut = performance.now();
    const minuterie = setInterval(() => setT(((performance.now() - debut) / 1000) % TOUR_S), 100);
    let son: AudioContext | undefined;
    try {
      son = new AudioContext();
      const note = son.createOscillator();
      const gain = son.createGain();
      note.type = 'square';
      note.frequency.value = 3000; // la hauteur d'un sifflet
      gain.gain.value = 0;
      note.connect(gain).connect(son.destination);
      note.start();
      volume.current = gain;
    } catch { /* sans son, l'écran clignote quand même */ }
    return () => {
      clearInterval(minuterie);
      volume.current = null;
      void son?.close().catch(() => {});
    };
  }, []);
  const allume = t < 60 && t % ECART_S < DUREE_S;
  useEffect(() => {
    if (volume.current) volume.current.gain.value = allume ? 1 : 0;
  }, [allume]);
  return (
    <div className={`signal${allume ? ' allume' : ''}`} role="dialog" aria-modal="true" aria-label="Signal de détresse">
      <p>{t < 60 ? 'SOS' : 'Pause : écoutez la réponse'}</p>
      <button type="button" className="btn urgence" autoFocus onClick={surFermer}>Arrêter le signal</button>
    </div>
  );
}

const GESTES: [string, string][] = [
  ['Il ne répond pas et ne respire pas normalement', 'Appelez le 112, haut-parleur allumé. Massage cardiaque : au milieu de la poitrine, bras tendus, 100 à 120 appuis par minute, 5 à 6 cm. Ne vous arrêtez qu’à l’arrivée des secours, ou relayez-vous.'],
  ['Il ne répond pas mais respire', 'Sur le côté, bouche vers le sol, tête en arrière. Couvrez-le, vérifiez sa respiration chaque minute.'],
  ['Il saigne beaucoup', 'Appuyez fort sur la plaie avec un tissu, sans relâcher, et allongez-le. Si cela ne suffit pas sur un bras ou une jambe : garrot large entre la plaie et le cœur, notez l’heure, ne le desserrez pas.'],
  ['Chute, douleur au dos ou au cou', 'Ne le bougez pas, sauf danger immédiat. Tenez sa tête, couvrez-le, parlez-lui.'],
  ['Cheville ou jambe', 'Ne forcez pas dessus. Froid enveloppé d’un tissu 15 minutes, bande, jambe surélevée. Déformée ou sans appui possible : immobilisez et appelez.'],
  ['Il a très froid', 'À l’abri du vent, vêtements mouillés retirés, couverture de survie et couches sèches. Boisson tiède et sucrée s’il est bien réveillé. Ni friction, ni alcool. S’il ne tremble plus ou devient confus : 112.'],
  ['Il a trop chaud, est confus', 'À l’ombre, mouillez la peau et ventilez. Confusion ou perte de connaissance : 112 tout de suite.'],
  ['Morsure de vipère', 'Restez calme et immobile, retirez bagues et montre, immobilisez le membre, appelez le 112. Ni garrot, ni incision, ni aspiration.'],
  ['Orage', 'Quittez crêtes, sommets et arbres isolés. Accroupi, pieds joints, sur le sac, loin des bâtons et à quelques mètres les uns des autres.'],
];

export default function SecoursPlus({ position }: { position: Position | null }) {
  const [signal, setSignal] = useState(false);
  const [montrer, setMontrer] = useState(false);
  const { divers, changer } = useDivers();
  const [avis, setAvis] = useState('');
  const fiche = divers?.fiche ?? {};
  const remplie = CHAMPS_FICHE.filter(([k]) => fiche[k]);
  const code = position && montrer ? qrSvg(`geo:${position[1].toFixed(5)},${position[0].toFixed(5)}`) : null;
  return (
    <>
      {signal && <Signal surFermer={() => setSignal(false)} />}
      {position && <p className="note">UTM (WGS 84) : <strong>{direUtm(position)}</strong></p>}
      <div className="ligne">
        <button type="button" className="btn" onClick={() => setSignal(true)}>Signal lumineux et sonore</button>
        {position && <button type="button" className="btn" aria-expanded={montrer} onClick={() => setMontrer(!montrer)}>Position en QR code</button>}
      </div>
      {code && (
        <figure className="qr">
          <svg viewBox={`0 0 ${code.n} ${code.n}`} role="img" aria-label="QR code de la position"><rect width={code.n} height={code.n} fill="#fff" /><path d={code.d} fill="#000" /></svg>
          <figcaption className="note">À lire avec l’appareil photo d’un autre téléphone, sans réseau.</figcaption>
        </figure>
      )}
      <details className="fiche">
        <summary>Premiers gestes</summary>
        {GESTES.map(([titre, texte]) => <div key={titre}><h4>{titre}</h4><p>{texte}</p></div>)}
        <p className="note">Protéger, alerter, secourir, dans cet ordre. Un rappel, pas une formation : suivez ce que dit le 112.</p>
      </details>
      <details className="fiche">
        <summary>Fiche médicale{remplie.length ? '' : ' : à remplir'}</summary>
        {remplie.length > 0 && <dl className="fiche-med">{remplie.map(([k, nom]) => <div key={k}><dt>{nom}</dt><dd>{fiche[k]}</dd></div>)}</dl>}
        {divers && (
          <details open={!remplie.length}>
            <summary>Modifier la fiche</summary>
            {CHAMPS_FICHE.map(([k, nom]) => (
              <label key={k} className="bloc">{nom}
                <input type="text" maxLength={300} autoComplete="off" defaultValue={fiche[k] ?? ''} onBlur={(e) => {
                  const v = e.target.value.trim();
                  if (v !== (fiche[k] ?? '')) void changer({ fiche: { ...fiche, [k]: v } }).then((ok) => setAvis(ok ? 'Enregistré.' : 'Enregistrement impossible.'));
                }} />
              </label>
            ))}
            {avis && <p role="status">{avis}</p>}
          </details>
        )}
        <p className="note">Sur ce téléphone et dans la sauvegarde, jamais dans une rando partagée. Lisible sans code par qui vous porte secours, appli ouverte.</p>
      </details>
    </>
  );
}
