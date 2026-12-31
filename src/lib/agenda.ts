// Agenda : les étapes d'une rando en fichier .ics, lu par le calendrier du téléphone.
import { ajouterJours } from './dates';
import type { Etape } from './etapes';
import { formaterDistance, formaterDuree } from './temps';

const echapper = (t: string): string => t.replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
/** Une ligne fait 75 octets au plus ; la suite commence par une espace. */
export function plier(ligne: string): string {
  const out: string[] = [];
  let courante = '';
  let octets = 0;
  for (const c of ligne) {
    const n = new TextEncoder().encode(c).length;
    if (octets + n > 74) {
      out.push(courante);
      courante = ' ';
      octets = 1;
    }
    courante += c;
    octets += n;
  }
  return [...out, courante].join('\r\n');
}
const compact = (date: string): string => date.replaceAll('-', '');

export function ecrireAgenda(rando: { id: string; nom: string; heureDepart?: string | undefined }, etapes: Pick<Etape, 'id' | 'nom' | 'date' | 'temps' | 'repos'>[], maintenant = new Date()): string {
  const cree = maintenant.toISOString().replace(/[-:]|\.\d+/g, '');
  const evenements = etapes.flatMap((e, i) => [
    'BEGIN:VEVENT',
    `UID:${rando.id}-${i}@carte-rando`,
    `DTSTAMP:${cree}`,
    `DTSTART;VALUE=DATE:${compact(e.date)}`,
    `DTEND;VALUE=DATE:${compact(ajouterJours(e.date, 1))}`,
    `SUMMARY:${echapper(`${rando.nom} : ${e.repos ? 'repos, ' : ''}${e.id === 'arrivee' ? 'arrivée' : `nuit à ${e.nom}`}`)}`,
    `DESCRIPTION:${echapper(e.repos ? 'Jour de repos.' : `Départ ${rando.heureDepart ?? '08:00'}. ${formaterDistance(e.temps.metres)}, + ${e.temps.plus} m, - ${e.temps.moins} m, environ ${formaterDuree(e.temps.heures)} sans les pauses.`)}`,
    'END:VEVENT',
  ]);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Carte rando//FR', ...evenements, 'END:VCALENDAR', ''].map(plier).join('\r\n');
}
