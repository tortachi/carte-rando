// D'où vient chaque donnée de la rando, et de quand elle date.
import { formaterJour } from '../lib/dates';
import { ATTRIBUTION_MONDE } from '../lib/planMonde';
import { vientDOsm } from '../lib/sources/overpass';
import { loinDeFrance } from '../lib/territoires';
import type { Randonnee } from '../types';

const ORIGINES = { ign: 'IGN BD TOPO', waymarked: 'OpenStreetMap, par Waymarked Trails', gpx: 'Fichier GPX ou lien reçu', dessin: 'tracé à la main, chemins IGN BD TOPO' };
const jour = (t: number | undefined) =>
  t === undefined ? 'date inconnue' : `lu le ${new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}`;

export default function Sources({ rando }: { rando: Randonnee }) {
  const { origine, releves = {} } = rando;
  const monde = loinDeFrance(rando.ligne);
  const osm = [...rando.pois, ...(rando.lieux ?? [])].some(vientDOsm);
  const lignes: [donnee: string, source: string, date: string][] = [
    ['Tracé', origine ? ORIGINES[origine.source] : 'inconnue', `${jour(rando.creeLe)}${origine?.majLe ? `, modifié le ${formaterJour(origine.majLe)} ${origine.majLe.slice(0, 4)}` : ''}`],
    ...(rando.cartes ? [['Cartes', monde ? ATTRIBUTION_MONDE : 'IGN, Plan IGN', jour(releves.cartes)] as [string, string, string]] : []),
    ...(rando.pois.length ? [['Refuges et gîtes', `refuges.info (CC BY-SA)${releves.logements && !monde ? ', IGN BD TOPO' : ''}${osm ? ', OpenStreetMap (ODbL)' : ''}`, `${jour(releves.refuges)} ; date de chaque fiche dans la fiche`] as [string, string, string]] : []),
    ...(rando.commerces ? [['Ravitaillement', 'OpenStreetMap (ODbL), par Overpass', `${jour(releves.commerces)} ; date de chaque fiche dans la liste`] as [string, string, string]] : []),
    ...(rando.gares || rando.arrets ? [['Gares et cars', [monde ? '' : 'IGN BD TOPO, horaires SNCF (ODbL)', rando.arrets ? 'OpenStreetMap (ODbL)' : ''].filter(Boolean).join(', '), jour(releves.gares)] as [string, string, string]] : []),
    ...(rando.lieux ? [['Lieux et eau', `${monde ? '' : 'IGN BD TOPO'}${osm ? `${monde ? '' : ', '}OpenStreetMap (ODbL)` : ''}` || 'aucune', `${jour(releves.lieux)} ; date de chaque lieu dans la liste`] as [string, string, string]] : []),
    ...(rando.difficulte ? [['Difficulté des sentiers', 'OpenStreetMap (ODbL), par Overpass', jour(releves.sentiers)] as [string, string, string]] : []),
    ...(releves.balises ? [['Sentiers balisés de la carte', 'OpenStreetMap (ODbL), par Overpass', jour(releves.balises)] as [string, string, string]] : []),
    ...(rando.parkings ? [['Parkings', 'OpenStreetMap (ODbL), par Overpass', jour(releves.parkings)] as [string, string, string]] : []),
    ...(rando.estives ? [['Alpages', 'Registre parcellaire (IGN, ASP, Licence Ouverte)', jour(releves.estives)] as [string, string, string]] : []),
    ...(rando.sorties ? [['Échappatoires', 'calcul de l’appli sur les sentiers et routes IGN BD TOPO', jour(releves.sorties)] as [string, string, string]] : []),
    ...(rando.zones ? [['Zones réglementées', 'Patrinat (OFB, MNHN), par l’IGN ; règles : parcs et arrêtés, lien sous chacune', jour(releves.zones)] as [string, string, string]] : []),
    ...(releves.relief ? [['Relief 3D et soleil', `${monde ? 'Terrain Tiles (Mapzen), EU-DEM, SRTM' : 'IGN RGE ALTI'} ; ombres calculées par l’appli`, jour(releves.relief)] as [string, string, string]] : []),
    ...(rando.meteo ? [['Météo', 'Open-Meteo (CC BY 4.0)', jour(rando.meteo.releveLe)] as [string, string, string]] : []),
  ];
  return (
    <details className="fiche">
      <summary>Sources et dates des données</summary>
      <dl className="sources">
        {lignes.map(([donnee, source, date]) => (
          <div key={donnee}><dt>{donnee}</dt><dd>{source}<small>{date}</small></dd></div>
        ))}
      </dl>
      <p className="note">Une fiche ancienne n’est pas forcément fausse, mais personne ne l’a revue depuis : vérifiez ce qui compte, surtout l’eau.</p>
    </details>
  );
}
