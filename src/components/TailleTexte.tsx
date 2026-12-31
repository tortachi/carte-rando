// Taille du texte du panneau : normale, grande ou très grande.
import type { Reglages } from '../types';

export default function TailleTexte({ reglages, surReglages }: { reglages: Reglages; surReglages: (r: Reglages) => void }) {
  return (
    <label>Taille du texte
      <select value={reglages.texte} onChange={(e) => surReglages({ ...reglages, texte: Number(e.target.value) })}>
        <option value={1}>Normale</option><option value={1.15}>Grande</option><option value={1.3}>Très grande</option>
      </select>
    </label>
  );
}
