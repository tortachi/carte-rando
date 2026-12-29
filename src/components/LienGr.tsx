// Renvoi vers gr-infos.com pour les GR : on ne recopie rien de leur site.
import { lienGr } from '../lib/gr';

export default function LienGr({ numero }: { numero: string | undefined }) {
  if (!numero) return null;
  return (
    <p>
      <a href={lienGr(numero)} target="_blank" rel="noopener noreferrer">GR {numero} sur gr-infos.com</a>{' '}
      <span className="note">(avec réseau)</span>
    </p>
  );
}
