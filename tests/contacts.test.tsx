import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import FicheRefuge from '../src/components/FicheRefuge';
import { ajouterContacts, reprendreContacts } from '../src/lib/sources/contacts';
import { telephonesDe, type Element } from '../src/lib/sources/overpass';
import type { PoiSurTrace } from '../src/types';

/** `m` : mètres vers le nord. */
const poi = (nom: string, detail: string, m = 0, fiche: PoiSurTrace['fiche'] = { equipements: [], telephones: [] }): PoiSurTrace => ({ id: `ign-${nom}`, nom, type: 'refuge', detail, position: [6, 45 + m / 111_195], d: 0, ecart: 0, fiche });
let id = 0;
const el = (tourism: string, name: string, m: number, tags: Record<string, string> = { phone: '+33 4 75 00 00 00' }): Element => ({ type: 'node', id: ++id, lon: 6, lat: 45 + m / 111_195, tags: { tourism, name, ...tags } });
const contact = (p: PoiSurTrace, ...e: Element[]) => ajouterContacts([p], e)[0]!.fiche?.osm;

it('rapproche par le nom, sans tenir compte des mots communs', () => {
  expect(contact(poi('Camping municipal du Lac', 'camping'), el('camp_site', 'Camping Le Lac', 600))).toMatchObject({ nom: 'Camping Le Lac', tel: '+33 4 75 00 00 00' });
  expect(contact(poi("Gîte d'étape la Bérarde", "gîte d'étape"), el('hostel', 'La Berarde', 300))?.tel).toBeDefined();
});
it('ne confond ni deux gîtes voisins, ni un gîte et un camping', () => {
  expect(contact(poi('Gîte la Grange', "gîte d'étape"), el('guest_house', 'Les Tilleuls', 90))).toBeUndefined();
  expect(contact(poi('Gîte des Tilleuls', "gîte d'étape"), el('camp_site', 'Les Tilleuls', 10))).toBeUndefined();
  expect(contact(poi('Gîte sans nom', "gîte d'étape"), el('hostel', 'A', 20), el('hostel', 'B', 30))).toBeUndefined();
  expect(contact(poi('Gîte du Lac', "gîte d'étape"), el('hostel', 'Gîte du Lac', 1500))).toBeUndefined();
});
it('au même endroit, accepte un hébergement sans nom mais pas un nom différent', () => {
  expect(contact(poi('Camping les Gravières', 'camping'), el('camp_site', 'Les eaux douces', 60))).toBeUndefined();
  expect(contact(poi('Camping sans nom', 'camping'), el('camp_site', 'Les Pins', 120))?.nom).toBe('Les Pins');
});
it('ignore une adresse de site douteuse, et une fiche sans rien d’utile', () => {
  expect(contact(poi('Camping A', 'camping'), el('camp_site', 'A', 5, { website: 'javascript:alert(1)' }))).toBeUndefined();
  expect(contact(poi('Camping B', 'camping'), el('camp_site', 'B', 5, { website: 'https://b.test', opening_hours: 'May-Sep' }))).toEqual({ nom: 'B', site: 'https://b.test', horaires: 'May-Sep' });
});
it('garde le contact quand l’IGN est relu, et préfère le numéro de la fiche', () => {
  const p = poi('Camping C', 'camping');
  const avec = ajouterContacts([p], [el('camp_site', 'C', 5)]);
  expect(telephonesDe(reprendreContacts([p], avec)[0]!)).toEqual(['+33 4 75 00 00 00']);
  expect(ajouterContacts(avec, [])[0]!.fiche!.osm).toBeUndefined();
  expect(telephonesDe({ fiche: { equipements: [], telephones: ['04'], osm: { nom: 'C', tel: '05' } } })).toEqual(['04']);
});
it('montre le numéro, le site et le nom trouvé', () => {
  const [p] = ajouterContacts([poi('Gîte D', "gîte d'étape")], [el('hostel', 'Gîte D', 5, { phone: '+33 4 75 11 11 11', website: 'https://d.test', opening_hours: 'May-Sep' })]);
  render(<FicheRefuge poi={p!} />);
  expect(screen.getByText('Appeler +33 4 75 11 11 11').getAttribute('href')).toBe('tel:+33475111111');
  expect(screen.getByText('Site internet').getAttribute('href')).toBe('https://d.test');
  expect(screen.getByText(/D’après OpenStreetMap, « Gîte D »/)).toBeTruthy();
});
