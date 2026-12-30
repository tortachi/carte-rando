import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import Reservations from '../src/components/Reservations';
import { ecrirePartage, lireFiche } from '../src/lib/partage';
import { noterReservation, nuitees, resumer } from '../src/lib/reservations';
import { REGLAGES_PAR_DEFAUT, type PoiSurTrace, type Randonnee } from '../src/types';

const poi = (id: string, d: number, detail: string): PoiSurTrace => ({ id, nom: `Chez ${id}`, type: 'refuge', detail, position: [6 + d / 78_600, 45], d, ecart: 0, fiche: { equipements: [], telephones: ['04 79 00 00 00'] } });
const rando: Randonnee = {
  id: 'r', nom: 'Essai', creeLe: 1, ligne: [[6, 45], [6.5, 45]], profil: [], manques: [], depart: '2027-07-10',
  pois: [poi('A', 10_000, 'refuge gardé'), poi('B', 20_000, 'cabane non gardée'), poi('biv-1', 25_000, 'bivouac'), poi('C', 30_000, 'camping')], nuits: ['A', 'B', 'biv-1', 'C'],
};
afterEach(cleanup);

describe('réservations', () => {
  it('compte ce qui se réserve : ni bivouac, ni cabane libre', () => {
    const l = nuitees(rando, REGLAGES_PAR_DEFAUT);
    expect(l.map((n) => [n.poi.id, n.date, n.reservation.etat])).toEqual([['A', '2027-07-10', 'appeler'], ['B', '2027-07-11', 'inutile'], ['C', '2027-07-13', 'appeler']]);
    expect(resumer(l)).toMatchObject({ faites: 0, total: 2 });
  });
  it('signale un plan changé après la réservation, puis se recale', () => {
    const [n] = nuitees(rando, REGLAGES_PAR_DEFAUT);
    const reservee = { ...rando, reservations: noterReservation(rando, n!, { etat: 'reserve', prix: 58 }) };
    expect(reservee.reservations).toEqual([{ nuit: 'A', etat: 'reserve', prix: 58, date: '2027-07-10', nuits: 1 }]);
    const decalee = { ...reservee, depart: '2027-07-12' };
    const [m] = nuitees(decalee, REGLAGES_PAR_DEFAUT);
    expect(m!.decalage).toContain('Réservé pour le');
    // Payer ne change pas le jour réservé ; prévenir le refuge, si.
    expect(noterReservation(decalee, m!, { etat: 'paye' })[0]!.date).toBe('2027-07-10');
    expect(noterReservation(decalee, m!, {}, true)[0]!.date).toBe('2027-07-12');
  });
  it('se remplit à l’écran, fait le total, et reste personnel', () => {
    let derniere = rando;
    function Ecran() {
      const [r, setR] = useState(rando);
      derniere = r;
      return <Reservations rando={r} liste={nuitees(r, REGLAGES_PAR_DEFAUT)} surModifier={(c) => setR({ ...r, ...c })} />;
    }
    render(<Ecran />);
    fireEvent.change(screen.getByLabelText('Réservation à Chez A'), { target: { value: 'reserve' } });
    fireEvent.change(screen.getByLabelText('Prix à Chez A'), { target: { value: '58.5' } });
    fireEvent.blur(screen.getByLabelText('Prix à Chez A'));
    fireEvent.change(screen.getByLabelText('Note pour Chez A'), { target: { value: 'au nom de Dupont' } });
    fireEvent.blur(screen.getByLabelText('Note pour Chez A'));
    expect(screen.getByText('Total : 58,5 €').parentElement!.textContent).toContain('dont 58,5 € à payer');
    expect(derniere.reservations).toEqual([{ nuit: 'A', etat: 'reserve', prix: 58.5, note: 'au nom de Dupont', date: '2027-07-10', nuits: 1 }]);
    fireEvent.change(screen.getByLabelText('Prix à Chez A'), { target: { value: '' } });
    fireEvent.blur(screen.getByLabelText('Prix à Chez A'));
    expect(derniere.reservations![0]).not.toHaveProperty('prix');
    expect(ecrirePartage(derniere)).not.toContain('Dupont');
    expect(lireFiche(JSON.parse(JSON.stringify(derniere)), 'r').reservations).toEqual(derniere.reservations);
  });
});
