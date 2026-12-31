// Allure type en un appui : enfants, raquettes, trail… règle la vitesse et la montée des temps de marche.
import { ALLURES } from '../lib/marche';
import type { Reglages } from '../types';

export default function AlluresTypes({ reglages, surReglages }: { reglages: Reglages; surReglages: (r: Reglages) => void }) {
  return (
    <div className="etiquettes" role="group" aria-label="Allure type">
      {ALLURES.map(({ id, nom, vitesseKmh, monteeMh }) => (
        <button key={id} type="button" className="btn" aria-pressed={reglages.vitesseKmh === vitesseKmh && reglages.monteeMh === monteeMh} onClick={() => surReglages({ ...reglages, vitesseKmh, monteeMh })}>{nom}</button>
      ))}
    </div>
  );
}
