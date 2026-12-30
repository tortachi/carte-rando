// Alpages traversés, et conduite à tenir devant un troupeau et ses chiens de protection.
import Icone from './Icone';
import { formaterDistance } from '../lib/temps';
import type { Randonnee } from '../types';

const km = (m: number) => (m / 1000).toFixed(1).replace('.', ',');

export default function Troupeaux({ estives }: { estives: NonNullable<Randonnee['estives']> }) {
  const total = estives.reduce((s, p) => s + p.a - p.de, 0);
  return (
    <details className="fiche">
      <summary><Icone nom="troupeau" /><span>Troupeaux et chiens{total > 0 ? ` (${formaterDistance(total)} d’alpages)` : ' : aucun grand alpage repéré'}</span></summary>
      {estives.length > 0 && <p>Alpages, landes et parcours pâturés : {estives.map((p) => `km ${km(p.de)} à ${km(p.a)}`).join(' · ')}.</p>}
      <p>Un chien de protection (patou, berger d’Anatolie) vit avec le troupeau et le défend. S’il vient vers vous en aboyant, il vérifie qui vous êtes.</p>
      <ul className="liste">
        <li><strong>De loin</strong> : contournez largement le troupeau, sans le traverser ni l’effrayer. Un détour vaut mieux.</li>
        <li><strong>Le chien arrive</strong> : arrêtez-vous, restez calme, parlez-lui doucement. Descendez de vélo.</li>
        <li><strong>Il reste devant vous</strong> : ne le fixez pas, tenez un sac ou une veste entre vous et lui, puis reculez lentement, sans lui tourner le dos.</li>
        <li><strong>À ne pas faire</strong> : courir, crier, brandir un bâton, lancer des pierres, le caresser ou le nourrir, prendre un agneau.</li>
        <li><strong>Avec votre chien</strong> : en laisse et contre vous, ou choisissez un autre chemin. S’il est attaqué, lâchez-le.</li>
      </ul>
      <p className="note">Refermez les clôtures derrière vous. Morsure : lavez, faites-la soigner, et signalez-la à la mairie.</p>
      <p className="note">Pâtures de plus de 10 ha du registre parcellaire (IGN, ASP, Licence Ouverte), déclarées une fois par an. Elles disent où un troupeau peut être, surtout de mai à octobre, pas où il est aujourd’hui ni s’il a des chiens. Aucune carte nationale des chiens n’existe : suivez les panneaux et demandez au refuge.</p>
    </details>
  );
}
