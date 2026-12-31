// Clinomètre : la pente sous le téléphone posé sur un bâton couché dans le sens de la pente.
import { useEffect, useState } from 'react';
import { autoriserBoussole, boussolePossible } from '../lib/boussole';

export default function Clinometre() {
  const [mesure, setMesure] = useState(false);
  const [pente, setPente] = useState<number | null>(null);
  const [avis, setAvis] = useState('');
  useEffect(() => {
    if (!mesure) return;
    const lire = (e: DeviceOrientationEvent) => {
      if (e.beta === null) return;
      const b = Math.abs(e.beta);
      setPente((p) => { const v = b > 90 ? 180 - b : b; return p === null ? v : p + 0.2 * (v - p); });
    };
    addEventListener('deviceorientation', lire);
    return () => removeEventListener('deviceorientation', lire);
  }, [mesure]);
  if (!boussolePossible()) return null;
  const demarrer = () => void autoriserBoussole().then((oui) => (oui ? setMesure(true) : setAvis('Capteurs refusés : autorisez « Mouvements et orientation » pour ce site.'))).catch(() => setAvis('Capteurs indisponibles.'));
  const ronde = pente === null ? null : Math.round(pente);
  return (
    <details className="fiche" onToggle={(e) => { if (!e.currentTarget.open) { setMesure(false); setPente(null); } }}>
      <summary>📐 Mesurer une pente</summary>
      <p>Couchez un bâton dans le sens de la pente, posez dessus le long côté du téléphone, écran vers le ciel.</p>
      {mesure ? <p className="coordonnees" role="status">{ronde === null ? 'Lecture…' : `${ronde}°`}</p> : <button type="button" className="btn" onClick={demarrer}>Mesurer</button>}
      {ronde !== null && ronde >= 30 && <p className="alerte">30° ou plus : sur la neige, une avalanche peut partir ici.</p>}
      {avis && <p role="status">{avis}</p>}
      <p className="note">À quelques degrés près. Ne vous engagez pas dans une pente douteuse pour la mesurer.</p>
    </details>
  );
}
