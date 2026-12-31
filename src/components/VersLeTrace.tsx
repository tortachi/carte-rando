// Hors du tracé : une flèche qui montre où le rejoindre, avec la boussole du téléphone.
import { useEffect, useState } from 'react';
import { autoriserBoussole, boussolePossible, suivreBoussole } from '../lib/boussole';
import { noter } from '../lib/erreurs';

/** L'iPhone ne donne la boussole qu'après un appui ; Android, tout de suite. */
const demande = (): boolean => 'requestPermission' in DeviceOrientationEvent;

export default function VersLeTrace({ cap }: { cap: number }) {
  const [active, setActive] = useState(() => boussolePossible() && !demande());
  const [regard, setRegard] = useState<number | null>(null);
  const [refus, setRefus] = useState(false);
  useEffect(() => {
    if (!active) return;
    // Sans boussole, pas de flèche : elle montrerait une fausse direction.
    return suivreBoussole(setRegard, () => setActive(false));
  }, [active]);

  const activer = () => void autoriserBoussole().then((oui) => {
    setActive(oui);
    setRefus(!oui);
  }).catch((e) => {
    noter('boussole', e);
    setRefus(true);
  });

  return (
    <div className="versletrace">
      {active && regard !== null && (
        <svg className="fleche" viewBox="0 0 72 72" role="img" aria-label="Direction du tracé, téléphone à plat">
          <path transform={`rotate(${cap - regard} 36 36)`} d="M36 5 60 62 36 49 12 62Z" fill="currentColor" />
        </svg>
      )}
      <p>
        Le tracé est au bout de la ligne rouge en pointillés, à vol d’oiseau. Barre rocheuse ou torrent entre les deux : revenez plutôt sur vos pas, marqués sur la carte.
        {boussolePossible() && demande() && !active && !refus && <><br /><button type="button" className="btn" onClick={activer}>Montrer la direction</button></>}
      </p>
    </div>
  );
}
