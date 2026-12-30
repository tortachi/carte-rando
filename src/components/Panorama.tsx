// « Quel est ce sommet ? » : panorama dessiné autour de soi, à faire glisser, avec le nom des montagnes. Sans réseau.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { lireRelief } from '../lib/db';
import { autoriserBoussole, boussolePossible, suivreBoussole } from '../lib/boussole';
import { positionSoleil } from '../lib/ensoleillement';
import { noter } from '../lib/erreurs';
import { distance, longueur, positionA } from '../lib/geo';
import { azimutVers, calculerPanorama, choisirNoms, PAS, RAYONS, type Panorama as Vue } from '../lib/panorama';
import { nomVersant } from '../lib/pentes';
import { formaterDistance } from '../lib/temps';
import type { Position, Randonnee } from '../types';
import Icone from './Icone';

/** Pixels par degré, et place des noms au-dessus des crêtes, du dessin, puis des repères en bas. */
const ECHELLE = 9;
const NOMS = 150;
const DESSIN = 160;
const BAS = 46;
const LARGEUR = 360 * ECHELLE;
/** Le dessin est refait dès qu'on a marché de cette distance. */
const BOUGE_M = 150;
const LETTRES = 22;
/** Abréviations des cartes de l'IGN : le nom propre reste entier. */
const ABREGES: [RegExp, string][] = [[/^Aiguilles?\b/, 'Aig.'], [/^Pointes?\b/, 'Pte'], [/^Rochers?\b/, 'Roch.'], [/^Montagne\b/, 'Mgne'], [/^Signal\b/, 'Sal']];

const DIRECTIONS = ['Nord', 'Nord-est', 'Est', 'Sud-est', 'Sud', 'Sud-ouest', 'Ouest', 'Nord-ouest'];
const abreger = (nom: string): string => {
  if (nom.length <= LETTRES) return nom;
  const court = ABREGES.reduce((n, [mot, abrege]) => n.replace(mot, abrege), nom.replace(/ \(.*/, ''));
  return court.length > LETTRES ? `${court.slice(0, LETTRES - 1).trimEnd()}…` : court;
};
/** Où mène le chemin : on sait dans quel sens regarder sans boussole. */
const versLaSuite = ({ ligne }: Randonnee, d: number): number => {
  const total = longueur(ligne);
  const de = Math.min(d, total - 1);
  return azimutVers(positionA(ligne, de), positionA(ligne, Math.min(total, de + 300)));
};

function Dessin({ vue, centre, soleil, tourner, surSilence }: { vue: Vue; centre: number; soleil: { azimut: number; hauteur: number }; tourner: boolean; surSilence: () => void }) {
  const boite = useRef<HTMLDivElement>(null);
  const debut = (Math.round((centre + 180) / PAS) * PAS) % 360;
  const x = (azimut: number): number => ((azimut - debut + 360) % 360) * ECHELLE;
  const noms = useMemo(() => choisirNoms(vue.sommets, 19 / ECHELLE), [vue]);
  const toutes = vue.cretes.at(-1)!;
  const crete = (azimut: number): number => toutes[Math.round(azimut / PAS) % RAYONS]!;
  // À l'échelle des sommets nommés : la pente où l'on marche peut monter jusque dans la place des noms.
  const haut = Math.max(4, ...(noms.length ? noms.map((s) => crete(s.azimut)) : toutes)) + 1;
  const bas = Math.min(-1, ...toutes) - 1;
  const parDegre = Math.min(2 * ECHELLE, DESSIN / (haut - bas));
  const pied = NOMS + (haut - bas) * parDegre;
  const y = (h: number): number => Math.min(pied, Math.max(0, NOMS + (haut - h) * parDegre));
  const contour = (plan: Float32Array): string =>
    [`0,${pied}`, ...Array.from({ length: RAYONS + 1 }, (_, i) => `${i * PAS * ECHELLE},${y(plan[(i + debut / PAS) % RAYONS]!).toFixed(1)}`), `${LARGEUR},${pied}`].join(' ');

  useLayoutEffect(() => {
    const b = boite.current;
    if (b) b.scrollLeft = LARGEUR / 2 - b.clientWidth / 2;
  }, [debut]);

  // Le dessin défile avec le téléphone : ce que l'on regarde est au milieu.
  useEffect(() => {
    if (!tourner) return;
    return suivreBoussole((cap) => {
      const b = boite.current;
      if (b) b.scrollLeft = ((cap - debut + 360) % 360) * ECHELLE - b.clientWidth / 2;
    }, surSilence);
  }, [tourner, debut, surSilence]);

  return (
    <div ref={boite} className="panorama" role="region" aria-label="Panorama à faire glisser" tabIndex={0}>
      <svg width={LARGEUR} height={pied + BAS} role="img" aria-label={`Montagnes tout autour : ${noms.length} sommets nommés, décrits dans la liste`}>
        {vue.cretes.map((c, k) => <polygon key={k} className={`plan${k}`} points={contour(c)} />).reverse()}
        {noms.map((s) => {
          const [px, py] = [x(s.azimut), y(Math.min(s.hauteur, crete(s.azimut)))];
          return (
            <g key={`${s.nom}/${s.position.join('/')}`}>
              <line x1={px} x2={px} y1={NOMS - 8} y2={py} />
              <text transform={`translate(${px + 3} ${NOMS - 12}) rotate(-55)`}>{abreger(s.nom)}</text>
            </g>
          );
        })}
        {DIRECTIONS.map((nom, i) => {
          const px = x(i * 45);
          // Au bord du dessin, le nom reste entier.
          return <text key={nom} className="cap" x={px} y={pied + 18} textAnchor={px < 40 ? 'start' : px > LARGEUR - 40 ? 'end' : 'middle'}>{nom}</text>;
        })}
        <text className="cap chemin" x={x(centre)} y={pied + 38} textAnchor="middle">▲ le chemin</text>
        {soleil.hauteur > crete(soleil.azimut) && <text className="astre" x={x(soleil.azimut)} y={Math.max(NOMS + 22, y(soleil.hauteur))} textAnchor="middle">☀️</text>}
      </svg>
    </div>
  );
}

function Contenu({ rando, position, d }: { rando: Randonnee; position: Position | null; d: number }) {
  const vise = position ?? positionA(rando.ligne, d);
  const [ici, setIci] = useState(vise);
  const [vue, setVue] = useState<Vue | null>(null);
  const [etat, setEtat] = useState('Dessin des montagnes…');
  const [tourner, setTourner] = useState(false);
  const [avis, setAvis] = useState('');
  const silence = useCallback(() => {
    setTourner(false);
    setAvis('La boussole ne répond pas sur ce téléphone : faites glisser le dessin.');
  }, []);
  const suivreTelephone = () => {
    if (tourner) return setTourner(false);
    void autoriserBoussole().then((permis) => {
      setTourner(permis);
      setAvis(permis ? '' : 'Boussole refusée : autorisez « Mouvements et orientation » pour ce site, puis réessayez.');
    }).catch((e) => {
      noter('boussole', e);
      silence();
    });
  };
  const loin = distance(ici, vise) > BOUGE_M;
  useEffect(() => {
    if (loin) setIci(vise);
  }, [loin, vise]);

  const { ligne, sommets } = rando;
  useEffect(() => {
    let abandonne = false;
    void lireRelief(ligne)
      .then((relief) => relief && calculerPanorama(relief, ici, sommets ?? []))
      .then((v) => {
        if (abandonne) return;
        setVue(v);
        setEtat(v ? '' : 'Relief pas encore sur le téléphone à cet endroit : touchez « Actualiser » dans « Préparer », avec du réseau.');
      })
      .catch((e) => {
        noter('panorama', e);
        if (!abandonne) setEtat('Panorama impossible à dessiner.');
      });
    return () => {
      abandonne = true;
    };
  }, [ligne, sommets, ici]);

  if (!vue) return <p className="note" role="status">{etat}</p>;
  return (
    <>
      <p className="note">
        {position ? 'Vu de votre position.' : `Vu du km ${(d / 1000).toFixed(1).replace('.', ',')} du parcours.`} Au centre, la direction du chemin ; ☀️ : le soleil en ce moment, s’il n’est pas caché. Faites glisser pour tourner sur vous-même.
      </p>
      {boussolePossible() && <button type="button" className="btn" aria-pressed={tourner} onClick={suivreTelephone}><Icone nom="boussole" />{tourner ? 'Ne plus suivre le téléphone' : 'Tourner avec le téléphone'}</button>}
      {avis && <p className="note" role="status">{avis}</p>}
      {tourner && <p className="note">Levez le téléphone devant vous. S’il se trompe, éloignez-le du métal et dessinez un 8 en l’air.</p>}
      <Dessin vue={vue} centre={versLaSuite(rando, d)} soleil={positionSoleil(ici, new Date())} tourner={tourner} surSilence={silence} />
      {!sommets && <p className="alerte">Noms des sommets pas encore lus : touchez « Actualiser » dans « Préparer », avec du réseau.</p>}
      {sommets && !vue.sommets.length && <p className="note">Aucun sommet nommé visible d’ici.</p>}
      {vue.sommets.length > 0 && (
        <details>
          <summary>Tous les sommets visibles ({vue.sommets.length})</summary>
          <ul className="liste">
            {vue.sommets.map((s) => (
              <li key={`${s.nom}/${s.position.join('/')}`}>
                <strong>{s.nom}</strong>
                <small>{s.alt} m environ · {nomVersant(s.azimut)} · à {formaterDistance(s.metres)}</small>
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="note">D’après le relief seul : ni arbres, ni nuages. Sommets français à moins de 20 km ; un sommet tout juste caché peut être nommé.</p>
    </>
  );
}

export default function Panorama(props: { rando: Randonnee; position: Position | null; d: number }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <details id="nav-panorama" className="fiche" onToggle={(e) => e.target === e.currentTarget && setOuvert(e.currentTarget.open)}>
      <summary>🏔️ Quels sont ces sommets ?</summary>
      {ouvert && <Contenu {...props} />}
    </details>
  );
}
