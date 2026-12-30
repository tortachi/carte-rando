import { describe, expect, it } from 'vitest';
import { coucherSoleil, denivele, formaterDuree, tempsRestant } from '../src/lib/temps';

const reglages = { vitesseKmh: 3, monteeMh: 400 };
const profil = [{ d: 0, alt: 1000 }, { d: 6000, alt: 1800 }, { d: 9000, alt: 1500 }];

describe('temps restant', () => {
  it('ajoute le temps de montée au temps à plat', () => {
    const t = tempsRestant(profil, 0, 6000, reglages);
    expect([t.metres, t.plus, t.heures]).toEqual([6000, 800, 4]); // 2 h à plat + 2 h de montée
  });
  it('ne compte que ce qui reste depuis la position', () => {
    const t = tempsRestant(profil, 3000, 9000, reglages);
    expect([t.plus, t.moins, t.heures]).toEqual([400, 300, 3]);
  });
  it('suit les réglages de vitesse', () => {
    expect(tempsRestant(profil, 6000, 9000, { vitesseKmh: 6, monteeMh: 400 }).heures).toBeCloseTo(0.6); // 300 m de descente à 500 m par heure
    expect(tempsRestant(profil, 6000, 9000, { vitesseKmh: 6, monteeMh: 800 }).heures).toBe(0.5);
  });
  it('signale l’absence de relief', () => {
    expect(tempsRestant([], 0, 3000, reglages)).toMatchObject({ reliefConnu: false, heures: 1 });
  });
  it('vaut zéro une fois le point dépassé', () => {
    expect(tempsRestant(profil, 8000, 6000, reglages).heures).toBe(0);
  });
});

it('filtre le bruit du relief', () => {
  expect(denivele([100, 103, 100, 200, null, 150])).toEqual({ plus: 100, moins: 50 });
});
it('écrit une durée sans « 60 minutes »', () => {
  expect(formaterDuree(1.999)).toBe('2 h 00');
});
it('donne le coucher du soleil du solstice d’été à Tignes, vers 19 h 25 UTC', () => {
  const s = coucherSoleil([6.9, 45.47], new Date(2027, 5, 21, 12))!;
  expect(s.getUTCHours() + s.getUTCMinutes() / 60).toBeCloseTo(19.4, 0);
});
