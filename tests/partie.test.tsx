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

it('un contenu différé attend la première ouverture, puis reste une fois la partie refermée', async () => {
  const defiler = (Element.prototype.scrollIntoView = vi.fn());
  render(<Partie id="q" rando="r" titre="Mes étapes" differe><p id="long">Calcul</p></Partie>);
  const p = document.getElementById('q') as HTMLDetailsElement;
  expect(document.getElementById('long')).toBeNull();
  allerA('q');
  await vi.waitFor(() => expect(document.getElementById('long')).not.toBeNull());
  await vi.waitFor(() => expect(defiler).toHaveBeenCalledTimes(2)); // de nouveau, une fois le contenu là
  p.open = false;
  await new Promise((r) => setTimeout(r, 20));
  expect(document.getElementById('long')).not.toBeNull();
});
