import { afterEach, describe, expect, it, vi } from 'vitest';
import { capDe, ecartCap, suivreBoussole } from '../src/lib/boussole';

const android = (alpha: number, beta: number, gamma: number) => ({ absolute: true, alpha, beta, gamma });
afterEach(() => vi.useRealTimers());

describe('boussole', () => {
  it('donne le même cap téléphone à plat, incliné ou levé devant soi', () => {
    // alpha tourne à l'envers des aiguilles : 270 regarde l'est.
    for (const beta of [0, 30, 60, 89, 100]) expect(capDe(android(270, beta, 0))).toBeCloseTo(90, 5);
    expect(capDe(android(0, 45, 0))).toBeCloseTo(0, 5);
  });
  it('suit l’écran tourné en largeur', () => {
    // Posé à plat, tourné d'un quart à gauche : le haut du téléphone est à l'ouest, le haut de l'écran au nord.
    expect(ecartCap(0, capDe(android(90, 0, 0), 90)!)).toBeCloseTo(0, 5);
    expect(capDe({ webkitCompassHeading: 270, webkitCompassAccuracy: 10 }, 90)).toBe(0);
  });
  it('se tait plutôt que d’inventer le nord', () => {
    expect(capDe({ absolute: false, alpha: 10, beta: 0, gamma: 0 })).toBeNull();
    expect(capDe({ webkitCompassHeading: 12, webkitCompassAccuracy: -1 })).toBeNull();
    expect(ecartCap(350, 10)).toBe(20);
  });
  it('lisse, traverse le nord par le plus court, et dit quand rien ne vient', () => {
    vi.useFakeTimers();
    const [surCap, surSilence] = [vi.fn(), vi.fn()];
    const arreter = suivreBoussole(surCap, surSilence);
    vi.advanceTimersByTime(3100);
    expect(surSilence).toHaveBeenCalledOnce();
    const envoyer = (cap: number) => window.dispatchEvent(Object.assign(new Event('deviceorientation'), { webkitCompassHeading: cap }));
    envoyer(350);
    envoyer(10);
    expect(surCap.mock.calls.map((c) => Math.round(c[0] as number))).toEqual([350, 355]);
    arreter();
    envoyer(90);
    expect(surCap).toHaveBeenCalledTimes(2);
  });
});
