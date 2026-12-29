// Panneau de secours : position à transmettre, numéros d'urgence et abri le plus proche. Marche sans réseau de données.
import { useState } from 'react';
import type { Suivi } from '../hooks/useSuivi';
import { formaterInstant } from '../lib/dates';
import { positionA } from '../lib/geo';
import { coordonnees, lienSms, messageSecours, type Localisation, type Repli } from '../lib/secours';
import { altitudeA, formaterDistance, formaterDuree } from '../lib/temps';
import type { Randonnee } from '../types';

interface Props {
  rando: Randonnee;
  suivi: Suivi;
  total: number;
  replis: Repli[];
}

export default function Secours({ rando, suivi, total, replis }: Props) {
  const [copie, setCopie] = useState('');
  const { releve, ecart } = suivi;
  // Loin du tracé, l'altitude du tracé ne veut rien dire.
  const surTrace = !releve || (ecart !== null && ecart < 100);
  const lieu: Localisation = {
    position: releve?.position ?? positionA(rando.ligne, Math.min(suivi.d, total)),
    ...(releve ? { precision: releve.precision, date: releve.recu } : {}),
    altitude: surTrace ? altitudeA(rando.profil, suivi.d) : null,
  };
  const message = messageSecours(lieu, rando.nom);

  async function copier() {
    try {
      await navigator.clipboard.writeText(message);
      setCopie('Copié.');
    } catch {
      setCopie('Copie impossible : notez les chiffres ci-dessus.');
    }
  }

  return (
    <details className="secours">
      <summary>🆘 Secours et repli</summary>
      <p className="coordonnees">{coordonnees(lieu.position)}</p>
      <p>
        Latitude, longitude
        {releve
          ? ` · GPS à ${Math.round(releve.precision)} m près, ${formaterInstant(releve.recu)}`
          : ' · ⚠ position estimée sur le tracé : démarrez le GPS pour la vraie'}
        {lieu.altitude !== null && ` · environ ${Math.round(lieu.altitude)} m d’altitude`}
      </p>
      <div className="ligne">
        <a className="btn urgence" href="tel:112">Appeler le 112</a>
        <a className="btn" href={lienSms('114', message)}>SMS au 114</a>
        <a className="btn" href={lienSms('', message)}>SMS à un proche</a>
        <button type="button" className="btn" onClick={() => void copier()}>Copier</button>
      </div>
      {copie && <p role="status">{copie}</p>}
      <p className="note">
        Le 112 peut passer par un autre opérateur que le vôtre. Le 114 est le numéro d’urgence par SMS, en France, pour
        les personnes sourdes, malentendantes ou qui ne peuvent pas parler.
      </p>
      <h4>Se replier, le plus rapide d’abord</h4>
      <ol className="replis">
        {replis.map((r) => (
          <li key={r.sens}>
            <strong>{r.sens === 'avant' ? 'Continuer' : 'Faire demi-tour'} : {r.nom}</strong>
            <span>{formaterDuree(r.heures)} · {formaterDistance(r.metres)}{r.reliefConnu && ` · + ${r.plus} m · − ${r.moins} m`}</span>
            {r.poi && <span className="note">{r.poi.detail}</span>}
          </li>
        ))}
      </ol>
      <p className="note">Par le tracé seulement, ouverture non garantie.</p>
    </details>
  );
}
