// Préparation, avec réseau : chercher ou importer un tracé, choisir la portion et les nuits.
import { useMemo, useState, type FormEvent } from 'react';
import type { PointProfil, PoiSurTrace, Randonnee, Trace } from '../types';
import { associerTuiles, enregistrerRandonnee, enregistrerTuile, lireRandonnee, tuilePresente } from '../lib/db';
import { profilDepuisAltitudes, profilIgn } from '../lib/elevation';
import { FOND_HORS_LIGNE } from '../lib/fonds';
import { extraire, longueur } from '../lib/geo';
import { ecrireGpx, lireGpx, telechargerFichier } from '../lib/gpx';
import { chercherIgn, traceIgn, type Resultat } from '../lib/sources/ign';
import { poisLeLong } from '../lib/sources/refuges';
import { chercherWaymarked, traceWaymarked } from '../lib/sources/waymarked';
import { denivele, formaterDistance, formaterDuree, tempsRestant } from '../lib/temps';
import { cleTuile, creerPool, MAX_TUILES, OCTETS_PAR_TUILE, telecharger, tuilesCouloir, ZOOMS } from '../lib/tiles';
import type { Reglages } from '../types';
import Profil from './Profil';

interface Props {
  trace: Trace | null;
  rando: Randonnee | null;
  randos: Randonnee[];
  reglages: Reglages;
  surTrace: (t: Trace | null) => void;
  surRando: (r: Randonnee | null) => void;
  surChangement: () => Promise<void>;
  surSupprimer: (id: string) => Promise<void>;
  surPartir: () => void;
}

export default function Preparation(p: Props) {
  const [texte, setTexte] = useState('');
  const [source, setSource] = useState<'ign' | 'waymarked'>('ign');
  const [resultats, setResultats] = useState<Resultat[]>([]);
  const [etat, setEtat] = useState('');

  async function essayer(attente: string, echec: string, action: () => Promise<void>) {
    setEtat(attente);
    try {
      await action();
    } catch {
      setEtat(navigator.onLine ? echec : 'Pas de réseau : la préparation a besoin d’une connexion.');
    }
  }

  const chercher = (e: FormEvent) => {
    e.preventDefault();
    if (!texte.trim()) return;
    void essayer('Recherche…', 'La recherche n’a pas répondu. Réessayez.', async () => {
      const liste = await (source === 'ign' ? chercherIgn : chercherWaymarked)(texte.trim());
      setResultats(liste);
      setEtat(liste.length ? `${liste.length} itinéraires` : 'Aucun itinéraire. Essayez l’autre source ou un fichier GPX.');
    });
  };

  const ouvrir = (r: Resultat) =>
    void essayer('Chargement du tracé…', 'Tracé indisponible.', async () => {
      p.surTrace(await (r.source === 'ign' ? traceIgn : traceWaymarked)(r.id));
      setEtat('');
    });

  const importer = (fichier: File) =>
    void essayer('Lecture du fichier…', 'Fichier GPX illisible.', async () => {
      p.surTrace(lireGpx(await fichier.text(), fichier.name.replace(/\.gpx$/i, '')));
      setEtat('');
    });

  return (
    <div className="volet">
      {etat && <p role="status">{etat}</p>}
      {p.rando ? (
        <MaRando {...p} rando={p.rando} />
      ) : p.trace ? (
        <Apercu key={`${p.trace.nom}-${p.trace.source}`} {...p} trace={p.trace} setEtat={setEtat} />
      ) : (
        <>
          <form className="ligne" role="search" onSubmit={chercher}>
            <input type="search" value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Tour de la Vanoise…" aria-label="Nom d’une randonnée" />
            <button className="btn main">Chercher</button>
          </form>
          <div className="ligne">
            <select value={source} onChange={(e) => setSource(e.target.value as 'ign' | 'waymarked')} aria-label="Source">
              <option value="ign">IGN</option>
              <option value="waymarked">OpenStreetMap (GR)</option>
            </select>
            <label className="btn">
              Importer un GPX
              <input type="file" accept=".gpx,application/gpx+xml" className="masque" onChange={(e) => e.target.files?.[0] && importer(e.target.files[0])} />
            </label>
          </div>
          <ul className="liste">
            {resultats.map((r) => (
              <li key={`${r.source}-${r.id}`}>
                <button type="button" className="choix" onClick={() => ouvrir(r)}>
                  <strong>{r.nom}</strong>
                  <small>{r.detail}</small>
                </button>
              </li>
            ))}
          </ul>
          <h2>Mes randos</h2>
          <ul className="liste">
            {p.randos.length === 0 && <li className="note">Aucune rando préparée.</li>}
            {p.randos.map((r) => (
              <li key={r.id}>
                <button type="button" className="choix" onClick={() => p.surRando(r)}>
                  <strong>{r.nom}</strong>
                </button>
              </li>
            ))}
          </ul>
          <p className="note version">Version {__VERSION_APPLI__}</p>
        </>
      )}
    </div>
  );
}

function Apercu({ trace, surTrace, surRando, surChangement, setEtat }: Props & { trace: Trace; setEtat: (s: string) => void }) {
  const ligne = trace.morceaux[0]!;
  const total = useMemo(() => longueur(ligne), [ligne]);
  const ecarte = useMemo(() => trace.morceaux.slice(1).reduce((s, m) => s + longueur(m), 0), [trace]);
  const [de, setDe] = useState('0');
  const [a, setA] = useState((Math.floor(total / 100) / 10).toFixed(1));
  const [inverse, setInverse] = useState(false);
  const [occupe, setOccupe] = useState(false);

  async function creer(e: FormEvent) {
    e.preventDefault();
    const debut = Math.max(0, Number(de) * 1000);
    const fin = Math.min(total, Number(a) * 1000);
    if (!(fin - debut >= 200)) return setEtat('Choisissez une portion d’au moins 200 m.');
    if (fin - debut > 400_000) return setEtat('Plus de 400 km : découpez en plusieurs randos.');
    setOccupe(true);
    setEtat('Relief et refuges…');
    const entiere = debut < 100 && total - fin < 100;
    let portion = entiere ? ligne.slice() : extraire(ligne, debut, fin);
    let altitudes = entiere ? trace.altitudes?.slice() : undefined;
    if (inverse) {
      portion = portion.reverse();
      altitudes?.reverse();
    }
    const [profil, pois] = await Promise.allSettled([
      altitudes ? Promise.resolve<PointProfil[]>(profilDepuisAltitudes(portion, altitudes)) : profilIgn(portion),
      poisLeLong(portion),
    ]);
    const rando: Randonnee = {
      id: Date.now().toString(36),
      nom: `${trace.nom} (${formaterDistance(longueur(portion))})`,
      creeLe: Date.now(),
      ligne: portion,
      profil: profil.status === 'fulfilled' ? profil.value : [],
      pois: pois.status === 'fulfilled' ? (pois.value as PoiSurTrace[]) : [],
      nuits: [],
      manques: [profil.status === 'rejected' ? 'relief' : '', pois.status === 'rejected' ? 'refuges' : ''].filter(Boolean),
    };
    try {
      await enregistrerRandonnee(rando);
      await surChangement();
      surRando(rando);
      setEtat('');
    } catch {
      setEtat('Enregistrement impossible : le téléphone manque peut-être de place.');
      setOccupe(false);
    }
  }

  return (
    <form onSubmit={creer}>
      <button type="button" className="btn" onClick={() => surTrace(null)}>← Retour</button>
      <h2>{trace.nom}</h2>
      <p>{formaterDistance(total)}</p>
      {ecarte > 500 && (
        <p className="alerte">{formaterDistance(ecarte)} ne se raccordent pas au tracé principal (variantes ou trous) et sont laissés de côté. Vérifiez-le sur la carte.</p>
      )}
      <div className="ligne">
        <label>Du km<input type="number" min="0" step="0.1" value={de} onChange={(e) => setDe(e.target.value)} /></label>
        <label>au km<input type="number" min="0" step="0.1" value={a} onChange={(e) => setA(e.target.value)} /></label>
      </div>
      <label className="coche"><input type="checkbox" checked={inverse} onChange={(e) => setInverse(e.target.checked)} />Marcher dans l’autre sens</label>
      <button className="btn main" disabled={occupe}>Créer ma rando</button>
    </form>
  );
}

function MaRando({ rando, reglages, surRando, surChangement, surSupprimer, surPartir }: Props & { rando: Randonnee }) {
  const total = useMemo(() => longueur(rando.ligne), [rando.ligne]);
  const gabarit = FOND_HORS_LIGNE.url;
  const tuiles = useMemo(
    () => tuilesCouloir(rando.ligne, ZOOMS.filter((z) => z <= FOND_HORS_LIGNE.zoomMax)),
    [rando.ligne],
  );
  const [cartes, setCartes] = useState('');
  const [avance, setAvance] = useState<number | null>(null);
  const [arret, setArret] = useState<AbortController | null>(null);
  const { plus, moins } = denivele(rando.profil.map((x) => x.alt));
  const refuges = rando.pois.filter((x) => x.type === 'refuge');
  const bornes = [0, ...refuges.filter((r) => rando.nuits.includes(r.id)).map((r) => r.d).filter((d) => d > 100 && d < total - 100), total];

  function choisirNuit(id: string, oui: boolean) {
    const maj = { ...rando, nuits: oui ? [...rando.nuits, id] : rando.nuits.filter((x) => x !== id) };
    surRando(maj); // tout de suite : une case contrôlée par React reviendrait sinon en arrière
    void enregistrerRandonnee(maj).then(surChangement);
  }

  async function telechargerCartes() {
    const controle = new AbortController();
    setArret(controle);
    setCartes('');
    setAvance(0);
    void navigator.storage?.persist?.();
    const pool = creerPool();
    try {
      await associerTuiles(rando.id, tuiles.map((t) => cleTuile(gabarit, t)));
      const bilan = await telecharger(tuiles, {
        gabarit,
        obtenir: pool.obtenir,
        presente: tuilePresente,
        enregistrer: (t, cle, blob) => enregistrerTuile(gabarit, t, cle, blob),
        progres: (n) => (n % 10 === 0 || n === tuiles.length) && setAvance(n),
        signal: controle.signal,
      });
      // Relue : les nuits ont pu changer pendant le téléchargement.
      const actuelle = await lireRandonnee(rando.id);
      if (actuelle) {
        const maj = { ...actuelle, cartes: bilan.faites === tuiles.length };
        await enregistrerRandonnee(maj);
        await surChangement();
        surRando(maj);
      }
      setCartes(
        bilan.faites === tuiles.length
          ? `✓ Cartes complètes : utilisables sans réseau.${bilan.absentes ? ` (${bilan.absentes} image(s) introuvable(s) chez le fournisseur.)` : ''}`
          : `${bilan.plein ? 'Plus de place sur le téléphone. ' : ''}Incomplet : il manque ${tuiles.length - bilan.faites} images sur ${tuiles.length}. Relancez pour compléter.`,
      );
    } catch {
      setCartes('Téléchargement interrompu : le téléphone manque peut-être de place. Relancez pour compléter.');
    } finally {
      pool.fermer();
      setAvance(null);
      setArret(null);
    }
  }

  return (
    <>
      <button type="button" className="btn" onClick={() => surRando(null)} disabled={arret !== null}>← Mes randos</button>
      <h2>{rando.nom}</h2>
      <p>+ {plus} m · − {moins} m</p>
      {rando.manques.length > 0 && <p className="alerte">Non obtenu à la création : {rando.manques.join(', ')}. Recréez la rando avec du réseau.</p>}
      <button type="button" className="btn main" onClick={surPartir}>Partir : passer en mode En rando</button>
      <Profil profil={rando.profil} />

      <h3>Cartes hors ligne</h3>
      <p>{tuiles.length} images, environ {Math.ceil((tuiles.length * OCTETS_PAR_TUILE) / 1e6)} Mo.{rando.cartes && ' ✓ Déjà sur le téléphone.'}</p>
      {tuiles.length > MAX_TUILES ? (
        <p className="alerte">Trop grand (maximum {MAX_TUILES} images). Réduisez la portion.</p>
      ) : (
        <div className="ligne">
          <button type="button" className="btn main" onClick={telechargerCartes} disabled={arret !== null}>Télécharger les cartes</button>
          {arret && <button type="button" className="btn" onClick={() => arret.abort()}>Arrêter</button>}
        </div>
      )}
      {avance !== null && <><progress max={tuiles.length} value={avance} /><p>{avance} / {tuiles.length}</p></>}
      {cartes && <p role="status">{cartes}</p>}

      <h3>Mes nuits</h3>
      <ul className="liste">
        {refuges.length === 0 && <li className="note">Aucun refuge à moins de 500 m.</li>}
        {refuges.map((r) => (
          <li key={r.id}>
            <label className="coche">
              <input type="checkbox" checked={rando.nuits.includes(r.id)} onChange={(e) => choisirNuit(r.id, e.target.checked)} />
              <span><strong>{r.nom}</strong><small>km {(r.d / 1000).toFixed(1)} · {r.detail} · à {Math.round(r.ecart)} m</small></span>
            </label>
          </li>
        ))}
      </ul>

      <h3>Mes étapes</h3>
      <ol>
        {bornes.slice(1).map((fin, i) => {
          const t = tempsRestant(rando.profil, bornes[i]!, fin, reglages);
          return <li key={fin}>{formaterDistance(t.metres)} · + {t.plus} m · − {t.moins} m · environ {formaterDuree(t.heures)}</li>;
        })}
      </ol>
      <p className="note">Temps sans les pauses. Vérifiez l’ouverture des refuges et la météo.</p>
      <div className="ligne">
        <button type="button" className="btn" onClick={() => telechargerFichier('rando.gpx', ecrireGpx(rando.nom, [rando.ligne]))}>Exporter en GPX</button>
        <button type="button" className="btn" disabled={arret !== null} onClick={() => confirm('Retirer cette rando et ses cartes du téléphone ?') && void surSupprimer(rando.id)}>Retirer</button>
      </div>
    </>
  );
}
