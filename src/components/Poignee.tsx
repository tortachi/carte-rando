// Poignée entre la carte et le panneau : la glisser règle la hauteur de la carte, la toucher donne presque tout l'écran à la carte.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import * as db from '../lib/db';
import { noterDans } from '../lib/erreurs';

type Mode = 'preparer' | 'marche';
const GRANDE = 80;
const MOITIE = 50;
/** En dessous, le doigt a touché la poignée sans la glisser. */
const GLISSE_PX = 6;
type Parts = Partial<Record<Mode, number>>;

export default function Poignee({ mode }: { mode: Mode }) {
  const bouton = useRef<HTMLButtonElement>(null);
  const [parts, setParts] = useState<Parts>({});
  const prise = useRef<{ y: number; hauteur: number; part: number | null } | null>(null);
  const glissee = useRef(false);
  const part = parts[mode];

  useEffect(() => {
    void db.lireValeur<Parts>('hauteurCarte').then((p) => p && setParts(p), noterDans('hauteur de la carte'));
  }, []);
  // Posée directement sur la page : pendant le geste, rien d'autre n'est redessiné.
  const poser = (valeur: number | undefined) => {
    const main = bouton.current!.parentElement!;
    if (valeur === undefined) main.style.removeProperty('--part');
    else main.style.setProperty('--part', `${valeur}%`);
  };
  useEffect(() => poser(part), [part]);

  const garder = (valeur: number) => {
    const suite = { ...parts, [mode]: Math.round(Math.min(95, Math.max(5, valeur))) };
    setParts(suite);
    db.ecrireValeur('hauteurCarte', suite).catch(noterDans('hauteur de la carte'));
  };
  /** Ce que la carte occupe vraiment : les hauteurs minimales peuvent la retenir. */
  const mesurer = () => {
    const main = bouton.current!.parentElement!;
    return { zone: main.querySelector('.zone')!.clientHeight, total: main.clientHeight || 1 };
  };

  const prendre = (e: PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    glissee.current = false;
    prise.current = { y: e.clientY, hauteur: mesurer().zone, part: null };
  };
  const glisser = (e: PointerEvent) => {
    const p = prise.current;
    if (!p || (!glissee.current && Math.abs(e.clientY - p.y) < GLISSE_PX)) return;
    glissee.current = true;
    p.part = ((p.hauteur + e.clientY - p.y) / mesurer().total) * 100;
    poser(p.part);
  };
  const lacher = () => {
    if (prise.current?.part != null) garder((mesurer().zone / mesurer().total) * 100);
    prise.current = null;
  };
  const clavier = (e: KeyboardEvent) => {
    const pas = e.key === 'ArrowDown' ? 10 : e.key === 'ArrowUp' ? -10 : 0;
    if (!pas) return;
    e.preventDefault();
    const { zone, total } = mesurer();
    garder((zone / total) * 100 + pas);
  };

  const grande = (part ?? 0) > 65;
  return (
    <button ref={bouton} type="button" className="poignee" aria-label={grande ? 'Réduire la carte à la moitié de l’écran' : 'Donner presque tout l’écran à la carte'}
      onPointerDown={prendre} onPointerMove={glisser} onPointerUp={lacher} onPointerCancel={lacher} onKeyDown={clavier}
      onClick={() => {
        if (!glissee.current) garder(grande ? MOITIE : GRANDE);
        glissee.current = false;
      }} />
  );
}
