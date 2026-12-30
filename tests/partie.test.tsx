import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import Partie, { allerA } from '../src/components/Partie';

afterEach(cleanup);
const partie = () => (
  <Partie id="p" rando="r" titre="Mes nuits" resume="3 nuits prévues">
    <details id="dedans"><summary>Fiche</summary><p id="fond">Texte</p></details>
  </Partie>
);
const deplier = async (d: HTMLDetailsElement) => vi.waitFor(() => expect(d.open).toBe(true));

it('ouvre tout ce qui cache l’endroit demandé, et le reste après un aller-retour', async () => {
  Element.prototype.scrollIntoView = vi.fn();
  const vue = render(partie());
  const p = document.getElementById('p') as HTMLDetailsElement;
  expect(p.open).toBe(false);
  screen.getByText('3 nuits prévues');
  allerA('fond');
  expect((document.getElementById('dedans') as HTMLDetailsElement).open).toBe(true);
  await deplier(p);
  await new Promise((r) => setTimeout(r, 20)); // l'événement « toggle » arrive après coup
  vue.unmount();
  render(partie());
  expect((document.getElementById('p') as HTMLDetailsElement).open).toBe(true);
});
