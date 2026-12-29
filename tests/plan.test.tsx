import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ChangerPlan from '../src/components/ChangerPlan';
import { ajouterJours, aujourdHui } from '../src/lib/dates';
import { etapesDe } from '../src/lib/etapes';
import { ARRIVEE, changerPlan, nuitsPossibles } from '../src/lib/plan';
import { REGLAGES_PAR_DEFAUT, type PoiSurTrace, type Randonnee } from '../src/types';

const refuge = (id: string, km: number, detail = 'refuge gardé'): PoiSurTrace => ({ id, nom: `Refuge ${id}`, type: 'refuge', detail, position: [6.9, 45], d: km * 1000, ecart: 0, fiche: { equipements: [], telephones: ['04 79 00 00 00'] } });
// 0,6° de longitude à 45° : environ 47 km, plats ; 3 km/h, 6 h par jour au plus, soit 18 km.
const rando: Randonnee = {
  id: 'r', nom: 'r', creeLe: 0, ligne: [[6.4, 45], [7, 45]], profil: [], manques: [], depart: '2026-07-10',
  pois: [refuge('A', 10), refuge('B', 14), refuge('C', 25), refuge('D', 36)], nuits: ['B', 'C', 'D'],
};
const plan = (d: number, soir: string, jour = '2026-07-10', r = rando) => changerPlan(r, REGLAGES_PAR_DEFAUT, d, soir, jour);
const appels = (p: ReturnType<typeof plan>[number]) => p.reservations.map((r) => `${r.action} ${r.refuge.id} ${r.avant.map((x) => x.slice(8)).join('+')}>${r.apres.map((x) => x.slice(8)).join('+')}`);

afterEach(cleanup);

describe('changement de plan', () => {
  it('s’arrêter plus tôt : reprend le plan si l’étape suivante reste tenable', () => {
    const [p, ...autres] = plan(8000, 'A');
    expect(p).toMatchObject({ titre: 'Reprendre le plan prévu', nuits: ['A', 'C', 'D'], depart: '2026-07-10', enTrop: 0 });
    expect(appels(p!)).toEqual(['reserver A >10', 'annuler B 10>']);
    const decale = autres.find((x) => x.titre === 'Décaler la suite')!;
    expect(appels(decale)).toEqual(['reserver A >10', 'deplacer B 10>11', 'deplacer C 11>12', 'deplacer D 12>13']);
    expect(p!.etapes[0]!.temps.metres).toBeCloseTo(2000, 0);
  });
  it('aller plus loin : avance la suite d’un jour, sans compter la nuit dépassée', () => {
    const [p] = plan(20_000, 'C');
    expect(p!.nuits).toEqual(['C', 'D']);
    expect(p!.etapes.map((e) => e.date)).toEqual(['2026-07-10', '2026-07-11', '2026-07-12']);
    expect(appels(p!)).toEqual(['annuler B 10>', 'deplacer C 11>10', 'deplacer D 12>11']);
  });
  it('garde les nuits déjà passées et date la suite à partir d’aujourd’hui', () => {
    const [p] = plan(20_000, 'C', '2026-07-11');
    expect(p).toMatchObject({ nuits: ['B', 'C', 'D'], depart: '2026-07-10', reservations: [] });
    // Un jour de retard sur les dates prévues : tout glisse.
    const [retard] = plan(20_000, 'C', '2026-07-12');
    expect(retard).toMatchObject({ nuits: ['B', 'C', 'D'], depart: '2026-07-11' });
    expect(appels(retard!)).toEqual(['deplacer C 11>12', 'deplacer D 12>13']);
  });
  it('déconseille une journée trop longue', () => {
    const r = { ...rando, pois: [refuge('A', 5), refuge('B', 14), refuge('D', 30)], nuits: ['B', 'D'] };
    const plans = plan(4000, 'A', '2026-07-10', r);
    expect(plans[0]!.nuits).toEqual(['A', 'B', 'D']);
    expect(plans.at(-1)).toMatchObject({ nuits: ['A', 'D'] });
    expect(plans.at(-1)!.enTrop).toBeGreaterThan(2);
  });
  it('finir aujourd’hui annule tout ce qui suit, sauf les cabanes sans gardien', () => {
    const r = { ...rando, pois: [refuge('B', 14), refuge('C', 25, 'cabane non gardée'), refuge('D', 36)] };
    const plans = plan(33_000, ARRIVEE, '2026-07-11', r);
    expect(plans.map((p) => p.nuits)).toEqual([['B']]);
    expect(appels(plans[0]!)).toEqual(['annuler D 12>']);
  });
  it('ne propose que des nuits atteignables, y compris celle où l’on est', () => {
    expect(nuitsPossibles(rando, REGLAGES_PAR_DEFAUT, 10_200).map((c) => c.id)).toEqual(['A', 'B', 'C', 'D', ARRIVEE, 'repos:A']);
    expect(nuitsPossibles(rando, REGLAGES_PAR_DEFAUT, 0).map((c) => c.id)).toEqual(['A', 'B', 'C', 'D']);
    expect(plan(0, 'inconnu')).toEqual([]);
  });
});

describe('jour de repos', () => {
  const avecRepos = { ...rando, nuits: ['B', 'D', 'B', 'C'] };
  it('ajoute une journée sur place, sans marche, et décale les dates', () => {
    const e = etapesDe(avecRepos, REGLAGES_PAR_DEFAUT);
    expect(e.map((x) => [x.id, x.date.slice(8), x.repos])).toEqual([['B', '10', false], ['B', '11', true], ['C', '12', false], ['D', '13', false], ['arrivee', '14', false]]);
    expect(e[1]!.temps).toMatchObject({ metres: 0, heures: 0 });
  });
  it('décidé en route : une nuit de plus ici, puis la suite', () => {
    const plans = plan(14_000, 'repos:B', '2026-07-11');
    const decale = plans.find((p) => p.titre === 'Décaler la suite')!;
    expect(decale).toMatchObject({ nuits: ['B', 'B', 'C', 'D'], depart: '2026-07-10' });
    expect(decale.etapes[0]).toMatchObject({ date: '2026-07-11', repos: true });
    expect(appels(decale)).toEqual(['reserver B >11', 'deplacer C 11>12', 'deplacer D 12>13']);
    expect(plans.find((p) => p.titre === 'Reprendre le plan prévu')!.nuits).toEqual(['B', 'B', 'D']);
  });
  it('déjà prévu : rien à changer, ni le soir de l’arrivée ni le jour même', () => {
    for (const [soir, jour] of [['B', '2026-07-10'], ['repos:B', '2026-07-11']] as const) {
      expect(plan(14_000, soir, jour, avecRepos).find((p) => p.titre === 'Reprendre le plan prévu')).toMatchObject({ nuits: ['B', 'B', 'C', 'D'], depart: '2026-07-10', reservations: [] });
    }
  });
  it('abandonné en route : la nuit de trop est annulée', () => {
    const p = plan(20_000, 'C', '2026-07-11', avecRepos)[0]!;
    expect(p).toMatchObject({ nuits: ['B', 'C', 'D'], depart: '2026-07-10' });
    expect(appels(p)).toEqual(['annuler B 11>', 'deplacer C 12>11', 'deplacer D 13>12']);
  });
  it('décidé le soir de l’arrivée : cette nuit et la suivante, sans toucher au départ', () => {
    const plans = plan(14_000, 'repos:B', '2026-07-10');
    const decale = plans.find((p) => p.titre === 'Décaler la suite')!;
    expect(decale).toMatchObject({ nuits: ['B', 'B', 'C', 'D'], depart: '2026-07-10' });
    expect(decale.etapes.map((e) => [e.id, e.repos]).slice(0, 2)).toEqual([['B', false], ['B', true]]);
    expect(appels(decale)).toEqual(['reserver B >11', 'deplacer C 11>12', 'deplacer D 12>13']);
    expect(plans.find((p) => p.titre === 'Reprendre le plan prévu')!.nuits).toEqual(['B', 'B', 'D']);
    expect(plan(14_000, 'repos:B', '2026-07-10', avecRepos)[0]).toMatchObject({ nuits: ['B', 'B', 'C', 'D'], reservations: [] });
  });
  it('dans un refuge qui n’était pas prévu', () => {
    const p = plan(10_000, 'repos:A', '2026-07-11', { ...rando, nuits: ['C', 'D'] }).find((x) => x.titre === 'Décaler la suite')!;
    expect(p).toMatchObject({ nuits: ['A', 'A', 'C', 'D'], depart: '2026-07-10' });
  });
});

it('adopte un plan, dit qui prévenir, et permet de revenir en arrière', () => {
  const surModifier = vi.fn();
  render(<ChangerPlan rando={{ ...rando, depart: aujourdHui() }} reglages={REGLAGES_PAR_DEFAUT} d={8000} surModifier={surModifier} />);
  const details = document.querySelector('details')!;
  details.open = true;
  fireEvent(details, new Event('toggle'));
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'A' } });
  fireEvent.click(within(screen.getByRole('region', { name: 'Reprendre le plan prévu' })).getByRole('button', { name: 'Adopter ce plan' }));
  expect(surModifier).toHaveBeenLastCalledWith({ nuits: ['A', 'C', 'D'], depart: aujourdHui() });
  expect(screen.getByRole('status').textContent).toMatch(/Refuge A : Réserver.*Refuge B : Annuler/);
  fireEvent.click(screen.getByRole('button', { name: 'Revenir au plan d’avant' }));
  expect(surModifier).toHaveBeenLastCalledWith({ nuits: ['B', 'C', 'D'], depart: aujourdHui() });
});
it('renvoie à la préparation tant que la rando n’a pas commencé', () => {
  render(<ChangerPlan rando={{ ...rando, depart: ajouterJours(aujourdHui(), 3) }} reglages={REGLAGES_PAR_DEFAUT} d={0} surModifier={vi.fn()} />);
  expect(screen.queryByRole('combobox')).toBeNull();
});
