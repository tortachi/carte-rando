import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import Prevenir, { RappelProche } from '../src/components/Prevenir';
import { faireBilan } from '../src/lib/bilan';
import type { Journee } from '../src/lib/carnet';
import { ecrirePartage, lireFiche } from '../src/lib/partage';
import { direInstant, messageDepart, pourChamp, prevoirRetour, rappel } from '../src/lib/prevenir';
import { REGLAGES_PAR_DEFAUT, type Randonnee } from '../src/types';

// 0,2° de longitude à 45° : environ 15,7 km plats, soit 5 h 15 à 3 km/h et 6 h 33 avec les pauses.
const rando: Randonnee = {
  id: 'r', nom: 'Tour du lac', creeLe: 0, ligne: [[6.4, 45], [6.6, 45]], profil: [], manques: [], depart: '2027-07-10', heureDepart: '09:00',
  pois: [{ id: 'A', nom: 'Refuge A', type: 'refuge', detail: 'refuge gardé', position: [6.5, 45], d: 7860, ecart: 0, fiche: { equipements: [], telephones: ['04 79 00 00 00'] } }], nuits: ['A'],
};
afterEach(() => { cleanup(); vi.useRealTimers(); });

it('compte les pauses, puis laisse trois heures de marge, à la demi-heure', () => {
  const { debut, retour, alerte } = prevoirRetour({ ...rando, nuits: [] }, REGLAGES_PAR_DEFAUT);
  expect(debut.toISOString()).toBe('2027-07-10T07:00:00.000Z'); // 9 h au départ du parcours, où que soit le téléphone
  expect((retour.getTime() - debut.getTime()) / 3_600_000).toBeCloseTo((15.72 / 3) * 1.25, 1);
  expect(alerte.getTime() - retour.getTime()).toBeGreaterThanOrEqual(3 * 3_600_000);
  expect(alerte.getMinutes() % 30).toBe(0);
});
it('dit tout ce que les secours demanderont', () => {
  const { debut, alerte, retour } = prevoirRetour(rando, REGLAGES_PAR_DEFAUT);
  expect(pourChamp(retour).slice(0, 10)).toBe('2027-07-11');
  const m = messageDepart(rando, REGLAGES_PAR_DEFAUT, alerte, 'https://x.fr/#rando=1');
  for (const mot of ['Tour du lac', direInstant(debut), '45.00000,6.40000', 'Refuge A (04 79 00 00 00)', 'Retour prévu : dim. 11 juil.', '112', 'Mon parcours : https://x.fr/#rando=1']) expect(m).toContain(mot);
  // Téléphone réglé sur un autre fuseau que le parcours : le message dit lequel il suit.
  expect(m.includes('Heures de ')).toBe(pourChamp(debut) !== '2027-07-10T09:00');
  expect(messageDepart({ ...rando, nuits: [] }, REGLAGES_PAR_DEFAUT, alerte)).not.toContain('Nuits');
});
it('reste personnel, et survit à la sauvegarde', () => {
  expect(ecrirePartage({ ...rando, prevenu: 5 })).not.toContain('prevenu');
  expect(lireFiche(JSON.parse(JSON.stringify({ ...rando, prevenu: 5 })), 'r').prevenu).toBe(5);
});
it('note l’heure promise à l’envoi, et signale une heure absurde', () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-07-09T12:00:00') });
  const surModifier = vi.fn();
  render(<Prevenir rando={rando} reglages={REGLAGES_PAR_DEFAUT} surModifier={surModifier} />);
  const sms = screen.getByRole('link', { name: 'SMS' });
  expect(decodeURIComponent(sms.getAttribute('href')!)).toContain('Tour du lac');
  fireEvent.click(sms);
  expect(surModifier).toHaveBeenCalledWith({ prevenu: prevoirRetour(rando, REGLAGES_PAR_DEFAUT).alerte.getTime() });
  const champ = screen.getByLabelText(/S’inquiéter à partir du/);
  fireEvent.change(champ, { target: { value: '2027-07-10T12:00' } });
  screen.getByText(/avant votre retour prévu/);
  fireEvent.change(champ, { target: { value: '2027-07-01T12:00' } });
  screen.getByText(/déjà passée/);
});
it('en marche, rappelle qu’un proche attend, jusqu’à ce que ce soit réglé', () => {
  const h = 3_600_000;
  expect(rappel(undefined)).toBeNull();
  expect(rappel(100 * h, 90 * h)?.presse).toBe(false);
  expect(rappel(100 * h, 99 * h)?.presse).toBe(true);
  expect(rappel(100 * h, 149 * h)).toBeNull();
  const surModifier = vi.fn();
  const alerte = Date.now() + h;
  render(<RappelProche rando={{ ...rando, prevenu: alerte }} surModifier={surModifier} />);
  fireEvent.click(screen.getByRole('link', { name: 'SMS : 2 h de plus' }));
  expect(surModifier).toHaveBeenCalledWith({ prevenu: alerte + 2 * h });
  fireEvent.click(screen.getByRole('button', { name: /C’est fait/ }));
  expect(surModifier).toHaveBeenLastCalledWith({ prevenu: undefined });
});

const jour = (date: string, metres: number, plus = 0): Journee => ({ date, metres, plus, heures: metres / 3000, debut: 0, fin: 0 });
it('additionne les randos par année, sans les essais de GPS', () => {
  expect(faireBilan([{ id: 'a', nom: 'A', jours: [jour('2027-01-01', 100)] }])).toBeNull();
  const b = faireBilan([
    { id: 'a', nom: 'A', jours: [jour('2026-12-31', 9000, 500), jour('2027-01-01', 12000, 900)] },
    { id: 'b', nom: 'B', jours: [jour('2027-06-01', 15000, 200), jour('2027-06-02', 10000), jour('2027-06-03', 90)] },
  ])!;
  expect(b.annees.map((a) => [a.annee, a.randos, a.jours, a.nuits, a.metres])).toEqual([['2027', 2, 3, 1, 37000], ['2026', 1, 1, 0, 9000]]);
  expect([b.total.randos, b.total.jours, b.total.nuits, b.total.plus]).toEqual([2, 4, 2, 1600]);
  expect([b.plusLongue.nom, b.plusHaute?.nom]).toEqual(['B', 'A']);
});
