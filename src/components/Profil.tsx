// Profil altimétrique en SVG.
import type { PointProfil } from '../types';

/** Silhouette d'une rando dans la liste, sans échelle : elle aide à la reconnaître. */
export function Silhouette({ profil }: { profil: PointProfil[] }) {
  const connus = profil.filter((p): p is { d: number; alt: number } => p.alt !== null);
  if (connus.length < 2) return null;
  const bas = connus.reduce((m, p) => Math.min(m, p.alt), Infinity);
  const haut = connus.reduce((m, p) => Math.max(m, p.alt), -Infinity);
  const total = profil.at(-1)!.d || 1;
  const points = connus.map((p) => `${((p.d / total) * 1000).toFixed(0)},${(140 - ((p.alt - bas) / (haut - bas || 1)) * 130).toFixed(0)}`);
  return (
    <svg className="silhouette" viewBox="0 0 1000 150" preserveAspectRatio="none" aria-hidden="true">
      <polygon points={`${points[0]!.split(',')[0]},150 ${points.join(' ')} ${points.at(-1)!.split(',')[0]},150`} />
      <polyline points={points.join(' ')} />
    </svg>
  );
}

export default function Profil({ profil, position, reperes = [] }: { profil: PointProfil[]; position?: number | undefined; reperes?: number[] }) {
  const connus = profil.filter((p): p is { d: number; alt: number } => p.alt !== null);
  if (connus.length < 2) return <p className="note">Profil indisponible.</p>;
  const total = profil.at(-1)!.d || 1;
  const bas = connus.reduce((m, p) => Math.min(m, p.alt), Infinity);
  const haut = connus.reduce((m, p) => Math.max(m, p.alt), -Infinity);
  const x = (d: number) => (d / total) * 1000;
  const y = (alt: number) => 150 - ((alt - bas) / (haut - bas || 1)) * 140;
  const points = connus.map((p) => `${x(p.d).toFixed(1)},${y(p.alt).toFixed(1)}`).join(' ');
  return (
    <figure className="profil">
      <svg viewBox="0 0 1000 150" preserveAspectRatio="none" role="img" aria-label={`Profil de ${Math.round(bas)} à ${Math.round(haut)} mètres`}>
        <polygon points={`${x(connus[0]!.d)},150 ${points} ${x(connus.at(-1)!.d)},150`} />
        {reperes.map((d) => <line key={d} className="nuit" x1={x(d)} x2={x(d)} y1="0" y2="150" />)}
        {position !== undefined && <line x1={x(position)} x2={x(position)} y1="0" y2="150" />}
      </svg>
      <figcaption>
        Altitude de {Math.round(bas)} à {Math.round(haut)} m{reperes.length > 0 && ' · traits : nuits'}
      </figcaption>
    </figure>
  );
}
