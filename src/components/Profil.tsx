// Profil altimétrique en SVG ; avec `surPoint`, on y glisse le doigt et les pentes raides sont colorées.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { penteA, portionsRaides, SEUILS_RAIDEUR } from '../lib/profil';
import { altitudeA, formaterDistance } from '../lib/temps';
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

interface Props {
  profil: PointProfil[];
  position?: number | undefined;
  reperes?: number[];
  /** Point choisi, en mètres depuis le départ ; null quand on l'efface. */
  surPoint?: ((d: number | null) => void) | undefined;
}

export default function Profil({ profil, position, reperes = [], surPoint }: Props) {
  const [lu, setLu] = useState<number | null>(null);
  const interactif = surPoint !== undefined;
  const raides = useMemo(() => (interactif ? portionsRaides(profil) : []), [interactif, profil]);
  const prevenir = useRef(surPoint);
  prevenir.current = surPoint;
  // Profil quitté : le point qu'il montrait sur la carte part avec lui.
  useEffect(() => () => prevenir.current?.(null), []);

  const connus = profil.filter((p): p is { d: number; alt: number } => p.alt !== null);
  if (connus.length < 2) return <p className="note">Profil indisponible.</p>;
  const total = profil.at(-1)!.d || 1;
  const bas = connus.reduce((m, p) => Math.min(m, p.alt), Infinity);
  const haut = connus.reduce((m, p) => Math.max(m, p.alt), -Infinity);
  const x = (d: number) => (d / total) * 1000;
  const y = (alt: number) => 150 - ((alt - bas) / (haut - bas || 1)) * 140;
  const versSvg = (l: { d: number; alt: number }[]) => l.map((p) => `${x(p.d).toFixed(1)},${y(p.alt).toFixed(1)}`).join(' ');
  const portion = (de: number, a: number) => [de, ...connus.filter((p) => p.d > de && p.d < a).map((p) => p.d), a]
    .flatMap((d) => { const alt = altitudeA(profil, d); return alt === null ? [] : [{ d, alt }]; });

  const choisir = (d: number | null) => {
    const borne = d === null ? null : Math.min(total, Math.max(0, d));
    setLu(borne);
    surPoint?.(borne);
  };
  const toucher = (e: PointerEvent<HTMLDivElement>) => {
    if (e.type === 'pointermove' && !e.buttons) return;
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture?.(e.pointerId);
    const { left, width } = e.currentTarget.getBoundingClientRect();
    if (width) choisir(((e.clientX - left) / width) * total);
  };
  const clavier = (e: KeyboardEvent) => {
    const depart = lu ?? position ?? 0;
    const but = { ArrowRight: depart + total / 100, ArrowLeft: depart - total / 100, Home: 0, End: total, Escape: null }[e.key];
    if (but === undefined) return;
    e.preventDefault();
    choisir(but);
  };
  const decrire = (d: number) => {
    const [alt, pente] = [altitudeA(profil, d), penteA(profil, d)];
    const sens = pente === null ? '' : Math.abs(pente) < 2 ? ', plat' : `, ${pente > 0 ? 'monte' : 'descend'} à ${Math.abs(Math.round(pente))} %`;
    return `Km ${(d / 1000).toFixed(1).replace('.', ',')} : ${alt === null ? 'altitude inconnue' : `${Math.round(alt)} m`}${sens}`;
  };

  const dessin = (
    <svg viewBox="0 0 1000 150" preserveAspectRatio="none" role="img" aria-label={`Profil de ${Math.round(bas)} à ${Math.round(haut)} mètres`}>
      <polygon points={`${x(connus[0]!.d)},150 ${versSvg(connus)} ${x(connus.at(-1)!.d)},150`} />
      {raides.map((r) => <polyline key={r.de} className={`raide r${r.raideur}`} points={versSvg(portion(r.de, r.a))} />)}
      {reperes.map((d) => <line key={d} className="nuit" x1={x(d)} x2={x(d)} y1="0" y2="150" />)}
      {position !== undefined && <line x1={x(position)} x2={x(position)} y1="0" y2="150" />}
      {lu !== null && <line className="curseur" x1={x(lu)} x2={x(lu)} y1="0" y2="150" />}
    </svg>
  );
  return (
    <figure className="profil">
      {interactif ? (
        <div className="toucher" role="slider" tabIndex={0} aria-label="Point du profil" aria-valuemin={0} aria-valuemax={Math.round(total)} aria-valuenow={Math.round(lu ?? position ?? 0)}
          aria-valuetext={decrire(lu ?? position ?? 0)} onPointerDown={toucher} onPointerMove={toucher} onKeyDown={clavier}>{dessin}</div>
      ) : dessin}
      {lu !== null && <p className="lu"><strong>{decrire(lu)}</strong><button type="button" className="btn" onClick={() => choisir(null)}>Effacer</button></p>}
      <figcaption>
        Altitude de {Math.round(bas)} à {Math.round(haut)} m{reperes.length > 0 && ' · traits : nuits'}
        {raides.length > 0 && <>. Pente de plus de {[...SEUILS_RAIDEUR].reverse().map(([r, s]) => <span key={r}><i className={`ech t${r}`} />{s} %</span>)}</>}
        {interactif && lu === null && <><br />Glissez le doigt sur le profil : altitude, pente et endroit sur la carte ({formaterDistance(total)}).</>}
      </figcaption>
    </figure>
  );
}
