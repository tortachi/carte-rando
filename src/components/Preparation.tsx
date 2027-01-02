// Préparation, avec réseau : chercher ou importer un tracé, choisir la portion et les nuits.
import { memo, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { DureeCherchee, Position, Randonnee, Trace } from '../types';
import Alertes, { resumerAlertes } from './Alertes';
import AvantDepart from './AvantDepart';
import Partie, { allerA } from './Partie';
import PartagerLien from './PartagerLien';
import { actualiser, actualiserCommerces, actualiserDifficulte, actualiserBalises, actualiserParkings, revoirVillage } from '../lib/actualiser';
import { direAvalanches } from '../lib/avisDuJour';
import { aujourdHui } from '../lib/dates';
import { useFigee } from '../hooks/useFigee';
import { noter, noterDans } from '../lib/erreurs';
import { assezDePlace, compterManquantes, direBilan, direPoids, telechargerLot, tuilesPour } from '../lib/cartes';
import { useBulletins } from '../hooks/useBulletins';
import { useEcranAllume } from '../hooks/useEcranAllume';
import { enregistrerRandonnee, lireRelief, remplirJournal, modifierRandonnee, supprimerCartes } from '../lib/db';
import { etiquettesDe, FAITE, versJournal } from '../lib/dejaMarchee';
import { extraireProfil, profilDepuisAltitudes, profilIgn } from '../lib/elevation';
import { FOND_HORS_LIGNE, fondPour } from '../lib/fonds';
import { garderBivouacs, proposerTente } from '../lib/bivouac';
import { estBivouac, etapesDe, MAX_NUITS_SUR_PLACE, PREFIXE_BIVOUAC, proposerNuits } from '../lib/etapes';
import type { Vue } from '../lib/ensemble';
import { Illisible, lireFichierTrace } from '../lib/formats';
import { extraire, longueur } from '../lib/geo';
import { nomFichier, telechargerFichier } from '../lib/gpx';
import { lireCatalogue } from '../lib/catalogue';
import { resituer } from '../lib/fiche';
import { numeroGr } from '../lib/gr';
import { contientLien, LIEN_ABIME, lireLien } from '../lib/lien';
import { ecrirePartage, lirePartage, POINTS_MAX } from '../lib/partage';
import { MAX_TUILES_MONDE, OCTETS_PAR_TUILE_MONDE } from '../lib/planMonde';
import { chercherPentes } from '../lib/pentes';
import { perimes } from '../lib/ravitaillement';
import type { Relief } from '../lib/relief';
import { direInstant, rappel } from '../lib/prevenir';
import { reperesDuGpx } from '../lib/reperes';
import { rassembler } from '../lib/reunir';
import { MASSIFS, massifDe } from '../lib/massifs';
import { LONG_M } from '../lib/mesGr';
import { nuitees, resumer } from '../lib/reservations';
import { commencerGr } from '../lib/suiviGr';
import { chercherPartout, deDuree, normaliser } from '../lib/recherche';
import { traceIgn, type Resultat } from '../lib/sources/ign';
import { hebergementsLeLong, vientDeLIgn } from '../lib/sources/logements';
import { traceWaymarked } from '../lib/sources/waymarked';
import { denivele, formaterDistance } from '../lib/temps';
import { MAX_TUILES, OCTETS_PAR_TUILE } from '../lib/tiles';
import { loinDeFrance } from '../lib/territoires';
import type { Reglages } from '../types';
import { usePasse } from '../hooks/usePasse';
import { useRivieres } from '../hooks/useRivieres';
import type { Boucle } from '../lib/sources/boucles';
import Acces from './Acces';
import { AjouterBivouac, InterditsLocaux, AvisBivouac } from './Bivouac';
import Boucles, { vuesDe } from './Boucles';
import Corbeille from './Corbeille';
import NiveauRivieres from './NiveauRivieres';
import Difficulte from './Difficulte';
import MesGr, { AvancementGr } from './MesGr';
import Changements from './Changements';
import Especes from './Especes';
import LibererPlace from './LibererPlace';
import PlansB from './PlansB';
import Vigilances from './Vigilances';
import Nourriture from './Nourriture';
import CalquesHors from './CalquesHors';
import Comparer from './Comparer';
import AlluresTypes from './AlluresTypes';
import { DepartAuFrais, QuelJour } from './MeilleurJour';
import TailleTexte from './TailleTexte';
import { ecrireAgenda } from '../lib/agenda';
import { dupliquer } from '../lib/dupliquer';
import Decoupage from './Decoupage';
import { ChiffresRando, RaisonRando } from './Cotation';
import Etapes from './Etapes';
import ExportGpx from './ExportGpx';
import FichePapier from './FichePapier';
import FicheRefuge from './FicheRefuge';
import LienGr from './LienGr';
import Icone from './Icone';
import JournalErreurs from './JournalErreurs';
import Lieux from './Lieux';
import OuPartir, { type Portion } from './OuPartir';
import PentesRaides from './PentesRaides';
import Profil, { Silhouette } from './Profil';
import Ranger from './Ranger';
import Ravitaillement from './Ravitaillement';
import Prevenir from './Prevenir';
import Bilan from './Bilan';
import Reperes, { type Poser } from './Reperes';
import Reservations from './Reservations';
import Sac from './Sac';
import Troupeaux from './Troupeaux';
import ToutesSurCarte from './ToutesSurCarte';
import Troncons from './Troncons';
import Voiture from './Voiture';
import Sauvegarde from './Sauvegarde';
import Sources from './Sources';
import Zones from './Zones';

/** Au-delà, un bouton montre les autres : la recherche reste à portée. */
const RANDOS_EN_TETE = 3;
const DUREES: [DureeCherchee, string][] = [['longue', 'Plusieurs jours'], ['courte', 'Une journée'], ['toutes', 'Toutes']];

interface Props {
  trace: Trace | null;
  rando: Randonnee | null;
  randos: Randonnee[];
  reglages: Reglages;
  surReglages: (r: Reglages) => void;
  surTrace: (t: Trace | null) => void;
  surRando: (r: Randonnee | null) => void;
  surChangement: () => Promise<void>;
  surRestaure: () => Promise<void>;
  surSupprimer: (id: string) => Promise<void>;
  surPartir: () => void;
  /** Tracer à la main : depuis rien, ou une variante de ce tracé. */
  surDessiner: (base: Trace | null) => void;
  surReprendre: () => void;
  brouillon: boolean;
  /** Fichiers reçus d'une autre appli, à importer. */
  recus: File[] | null;
  surRecusLus: () => void;
  surComparer: (r: [Randonnee, Randonnee] | null) => void;
  surPoser: Poser;
  surCentrer: (p: Position) => void;
  surProfil: (d: number | null) => void;
  ensemble: Vue[] | null;
  surEnsemble: (v: Vue[] | null) => void;
  /** Hors de l'écran, en marche : gardée en vie pour ses téléchargements. */
  cachee: boolean;
}

/** Lu d'un bloc en mémoire. Une trace d'un point par seconde pendant dix jours reste au-dessous. */
const FICHIER_MAX = 50e6;
const FORMATS_LUS = '.gpx,.kml,.kmz,.tcx,.fit,.zip,.gz,.json,application/gpx+xml,application/json';

/** Cachée, elle ne se redessine que si ses données changent : chaque relevé GPS la recalculait en entier, pour rien. */
const inchangee = (avant: Props, apres: Props): boolean =>
  avant.cachee && apres.cachee && (Object.keys(apres) as (keyof Props)[]).every((k) => typeof apres[k] === 'function' || Object.is(avant[k], apres[k]));

export default memo(Preparation, inchangee);

function Preparation(p: Props) {
  const [texte, setTexte] = useState('');
  const [resultats, setResultats] = useState<Resultat[]>([]);
  const [toutes, setToutes] = useState(false);
  /** Numéro du GR cherché, pour renvoyer vers sa fiche. */
  const [grCherche, setGrCherche] = useState<string | undefined>();
  const [etat, setEtat] = useState('');
  /** Itinéraire ouvert : son identifiant, et le morceau conseillé par « Où partir ? ». */
  const [ouverte, setOuverte] = useState<Ouverte>({});

  // « ← Mes randos », « Créer ma rando »… : le bouton touché disparaît avec son écran. Le clavier et le lecteur d'écran
  // repartiraient du haut de la page : ils vont au titre du nouvel écran.
  const volet = useRef<HTMLDivElement>(null);
  const ecran = p.rando?.id ?? (p.trace ? 'trace' : 'liste');
  const avant = useRef(ecran);
  useEffect(() => {
    if (avant.current === ecran) return;
    avant.current = ecran;
    const titre = volet.current?.querySelector('h2');
    if (!titre || document.activeElement !== document.body) return;
    titre.tabIndex = -1;
    titre.focus({ preventScroll: true });
  }, [ecran]);

  async function essayer(attente: string, echec: string, action: () => Promise<void>, reseau = true) {
    setEtat(attente);
    try {
      await action();
    } catch (e) {
      noter(attente, e);
      setEtat(navigator.onLine || !reseau ? echec : 'Pas de réseau : la préparation a besoin d’une connexion.');
    }
  }

  const chercher = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!texte.trim()) return;
    if (contientLien(texte)) {
      try {
        p.surTrace(lireLien(texte));
        setTexte('');
        setEtat('');
      } catch (e) {
        noter('lien collé', e);
        setEtat(LIEN_ABIME);
      }
      return;
    }
    setGrCherche(numeroGr(normaliser(texte)));
    // Le clavier du téléphone se ferme : il cacherait les résultats.
    e.currentTarget.querySelector('button')?.focus();
    void essayer('Recherche…', 'La recherche n’a pas répondu. Réessayez.', async () => {
      const { resultats: trouves, enPanne } = await chercherPartout(texte);
      // Le massif nommé d'abord ; ses itinéraires ne sont pas montrés deux fois.
      const idees = massifDe(texte)?.itineraires ?? [];
      const liste = [...idees, ...trouves.filter((r) => !idees.some((i) => i.id === r.id && i.source === r.source))];
      setResultats(liste);
      const panne = enPanne.length ? ` ${enPanne.join(' et ')} n’a pas répondu : réessayez pour une liste complète.` : '';
      setEtat((liste.length ? `${liste.length} itinéraire${liste.length > 1 ? 's' : ''}.` : 'Aucun itinéraire. Essayez un autre nom, un numéro (« GR 107 ») ou un fichier GPX.') + panne);
    });
  };

  const ouvrir = (r: Resultat, portion?: Portion, reprendre = false) =>
    void essayer('Chargement du tracé…', 'Tracé indisponible.', async () => {
      const trace = await (r.source === 'ign' ? traceIgn : traceWaymarked)(r.id);
      const fiche = portion && (await lireCatalogue()).fiches[r.id];
      const ligne = trace.morceaux[0]!;
      const total = longueur(ligne);
      setOuverte({
        trace,
        ...(r.source === 'waymarked' ? { id: r.id } : {}),
        gr: r, reprendre,
        ...(fiche ? { de: resituer(ligne, total, fiche, portion.de), a: resituer(ligne, total, fiche, portion.a), depart: portion.depart } : {}),
      });
      p.surTrace(trace);
      setEtat('');
    });

  const importer = (fichiers: File[]) => {
    if (!fichiers.length) return setEtat('Aucun fichier reçu. Enregistrez-le sur le téléphone, puis touchez « Importer ».');
    if (fichiers.reduce((s, f) => s + f.size, 0) > FICHIER_MAX) return setEtat('Trop gros : 50 Mo au plus.');
    if (fichiers.length > 1) return importerPlusieurs(fichiers);
    const fichier = fichiers[0]!;
    void essayer('Lecture du fichier…', 'Fichier illisible, ou sans tracé : il faut un GPX, KML, KMZ, TCX, FIT ou une rando partagée.', async () => {
      if (/^\s*\{/.test(await fichier.slice(0, 100).text())) {
        const rando = await enregistrerRandonnee(lirePartage(await fichier.text()));
        await p.surChangement();
        p.surRando(rando);
        setEtat('Rando reçue. Il reste à télécharger ses cartes.');
      } else {
        try {
          const trace = await lireFichierTrace(fichier);
          setOuverte({});
          p.surTrace(trace);
          setEtat('');
        } catch (e) {
          if (!(e instanceof Illisible)) throw e;
          setEtat(e.message);
        }
      }
    }, false);
  };

  const importerPlusieurs = (fichiers: File[]) =>
    void essayer('Lecture des fichiers…', 'Fichiers illisibles.', async () => {
      const lus = await Promise.all(fichiers.map(async (f) => {
        try {
          return await lireFichierTrace(f);
        } catch (e) {
          noter('lecture d’un tracé', e);
          return f.name;
        }
      }));
      const rates = lus.filter((x) => typeof x === 'string');
      const traces = lus.filter((x) => typeof x !== 'string');
      if (traces.length) {
        setOuverte({});
        p.surTrace(rassembler(traces));
      }
      setEtat(rates.length ? `Non lu${rates.length > 1 ? 's' : ''}, il faut un GPX, KML, KMZ, TCX ou FIT : ${rates.join(', ')}.` : '');
    }, false);

  // Reçu par « Partager » (Android) : lu une fois, comme un import.
  const { recus, surRecusLus } = p;
  const lireRecus = useRef(importer);
  lireRecus.current = importer;
  useEffect(() => {
    if (!recus) return;
    surRecusLus();
    lireRecus.current(recus);
  }, [recus, surRecusLus]);

  const { duree } = p.reglages;
  // Un numéro de GR désigne un itinéraire précis : rien à trier.
  const montres = grCherche ? resultats : deDuree(resultats, duree);
  const caches = resultats.length - montres.length;
  const enFrance = montres.filter((r) => !r.etranger);
  const aLetranger = montres.filter((r) => r.etranger);
  const ligneResultat = (r: Resultat) => (
    <li key={`${r.source}-${r.id}`}>
      <button type="button" className="choix" onClick={() => ouvrir(r)}>
        <strong>{r.nom}</strong>
        <small>{r.detail}</small>
      </button>
    </li>
  );

  // Déjà des randos : elles passent en premier, sauf pendant une recherche.
  const randosDAbord = p.randos.length > 0 && resultats.length === 0;
  const [rangement, setRangement] = useState('');
  const rangements = useMemo(() => etiquettesDe(p.randos), [p.randos]);
  // La dernière rando d'une étiquette a pu la perdre : sans ce contrôle, la liste resterait vide.
  const choisie = rangements.includes(rangement) ? rangement : '';
  const rangees = choisie ? p.randos.filter((r) => r.etiquettes?.includes(choisie)) : p.randos;
  const montrees = randosDAbord && !toutes ? rangees.slice(0, RANDOS_EN_TETE) : rangees;
  const [enBoucle, setEnBoucle] = useState(false);
  const [boucles, setBoucles] = useState<Boucle[]>([]);
  const montreBoucles = p.ensemble?.some((v) => v.trace) ?? false;
  const basculerBoucles = () => {
    if (enBoucle && montreBoucles) p.surEnsemble(null);
    if (!enBoucle && boucles.length) p.surEnsemble(vuesDe(boucles));
    setEnBoucle(!enBoucle);
  };
  const mesRandos = (
    <>
      <h2>Mes randos</h2>
      {p.randos.length === 0 && (
        <div className="vide">
          <strong>Aucune rando préparée.</strong>
          <p>Cherchez un GR ou un tour, ou importez une trace : elle s’enregistre ici, prête à suivre sans réseau.</p>
        </div>
      )}
      {rangements.length > 0 && (
        <div className="etiquettes" role="group" aria-label="Montrer">
          {['', ...rangements].map((e) => <button key={e} type="button" className="btn" aria-pressed={choisie === e} onClick={() => setRangement(e)}>{e || 'Toutes'}</button>)}
        </div>
      )}
      <ul className="liste randos">
        {montrees.map((r) => (
          <li key={r.id}>
            <button type="button" className="choix" onClick={() => { setEtat(''); p.surRando(r); }}>
              <Silhouette profil={r.profil} />
              <span>
                <strong>{r.nom}</strong>
                <small>{[resumeDe(r), ...(r.etiquettes ?? [])].join(', ')}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <MesGr surOuvrir={(r) => ouvrir(r, undefined, true)} />
      {montrees.length < rangees.length && <button type="button" className="btn" onClick={() => setToutes(true)}>Voir toutes mes randos ({rangees.length})</button>}
      {p.randos.length > 0 && <ToutesSurCarte randos={rangees} ensemble={montreBoucles ? null : p.ensemble} surEnsemble={p.surEnsemble} />}
      <Corbeille randos={p.randos} surChangement={p.surChangement} />
      {randosDAbord && <h2>Nouvelle rando</h2>}
    </>
  );

  return (
    <div className="volet" ref={volet}>
      {(p.rando || !p.trace) && <p role="status">{etat}</p>}
      {p.rando ? (
        <MaRando key={p.rando.id} {...p} rando={p.rando} />
      ) : p.trace ? (
        <Apercu key={`${p.trace.nom}-${p.trace.source}-${p.trace.morceaux[0]!.length}`} {...p} trace={p.trace} ouverte={ouverte.trace === p.trace ? ouverte : {}} etat={etat} setEtat={setEtat} />
      ) : (
        <>
          {randosDAbord && mesRandos}
          <form className="ligne" role="search" onSubmit={chercher}>
            <input type="search" value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="GR 107, Tour de la Vanoise…" aria-label="Nom d’une randonnée" />
            <button className="btn main">Chercher</button>
          </form>
          <fieldset className="durees">
            <legend className="masque">Durée des randos cherchées</legend>
            {DUREES.map(([id, nom]) => (
              <label key={id}>
                <input type="radio" name="duree" className="masque" checked={duree === id} onChange={() => p.surReglages({ ...p.reglages, duree: id })} />
                {nom}
              </label>
            ))}
          </fieldset>
          {enFrance.length > 0 && <ul className="liste">{enFrance.map(ligneResultat)}</ul>}
          {aLetranger.length > 0 && (
            <details className="etranger" key={resultats[0]?.id} open={enFrance.length === 0}>
              <summary>Même recherche à l’étranger ({aLetranger.length})</summary>
              <ul className="liste">{aLetranger.map(ligneResultat)}</ul>
            </details>
          )}
          {caches > 0 && <p className="note">{caches} autre{caches > 1 ? 's' : ''} masqué{caches > 1 ? 's' : ''} par le choix de durée, d’après leur balisage. <button type="button" className="btn" onClick={() => p.surReglages({ ...p.reglages, duree: 'toutes' })}>Tout montrer</button></p>}
          <div className="entrees">
            <label className="entree">
              <Icone nom="importer" />
              <span><strong>Importer</strong><small>Un fichier</small></span>
              <input type="file" multiple accept={FORMATS_LUS} className="masque" onChange={(e) => {
                const fichiers = [...(e.target.files ?? [])]; // copiés avant de vider le champ
                e.target.value = ''; // sinon, rechoisir le même fichier ne ferait rien
                if (fichiers.length) importer(fichiers);
              }} />
            </label>
            {resultats.length === 0 && (
              <button type="button" className="entree" aria-expanded={enBoucle} onClick={() => { setEtat(''); basculerBoucles(); }}>
                <Icone nom="boucle" />
                <span><strong>Boucle</strong><small>Proposée</small></span>
              </button>
            )}
            {resultats.length === 0 && (
              <button type="button" className="entree" onClick={() => { setEtat(''); p.surDessiner(null); }}>
                <Icone nom="tracer" />
                <span><strong>Tracer</strong><small>Sur la carte</small></span>
              </button>
            )}
          </div>
          {resultats.length === 0 && enBoucle && <Boucles reglages={p.reglages} boucles={boucles} surBoucles={setBoucles} surPoser={p.surPoser} surCentrer={p.surCentrer} surOuvrir={(t) => { setOuverte({}); p.surTrace(t); }} surMontrer={p.surEnsemble} />}
          {resultats.length === 0 && p.brouillon && (
            <div className="ligne">
              <button type="button" className="btn" onClick={p.surReprendre}>Reprendre mon tracé</button>
            </div>
          )}
          {grCherche && (
            <div className="note">
              <LienGr numero={grCherche} />
              <p>Description et trace GPX. Téléchargez la trace sur leur page, puis touchez « Importer » ici. Leurs contenus sont réservés à l’usage privé.</p>
            </div>
          )}
          {resultats.length === 0 && <OuPartir reglages={p.reglages} surReglages={p.surReglages} surOuvrir={ouvrir} />}
          {resultats.length === 0 && (
            <details className="fiche">
              <summary><Icone nom="massif" />Idées par massif</summary>
              {MASSIFS.map((m) => (
                <details key={m.nom} className="fiche">
                  <summary>{m.nom}</summary>
                  <ul className="liste">{m.itineraires.map(ligneResultat)}</ul>
                </details>
              ))}
            </details>
          )}
          {!randosDAbord && mesRandos}
          <Bilan randos={p.randos} />
          <Comparer randos={p.randos} reglages={p.reglages} surComparer={p.surComparer} />
          <LibererPlace randos={p.randos} reglages={p.reglages} surChangement={p.surChangement} />
          <Sauvegarde vide={p.randos.length === 0} surRestaure={p.surRestaure} />
          <p className="note version">Version {__VERSION_APPLI__}</p>
          <TailleTexte reglages={p.reglages} surReglages={p.surReglages} />
          <JournalErreurs />
        </>
      )}
    </div>
  );
}

/** « 42 km, + 2 300 m, 3 nuits » : de quoi reconnaître une rando dans la liste. */
function resumeDe(r: Randonnee): string {
  const montee = r.profil.some((x) => x.alt !== null) && `+ ${denivele(r.profil.map((x) => x.alt)).plus.toLocaleString('fr-FR')} m`;
  return [formaterDistance(longueur(r.ligne)), montee, r.nuits.length > 0 && `${r.nuits.length} nuit${r.nuits.length > 1 ? 's' : ''}`].filter(Boolean).join(', ');
}

interface Ouverte {
  /** Le tracé dont il s'agit : ce qui suit ne vaut que pour lui. */
  trace?: Trace;
  id?: string;
  /** Itinéraire d'où il vient : il peut se marcher en plusieurs fois. */
  gr?: Resultat;
  reprendre?: boolean;
  /** En mètres. */
  de?: number;
  a?: number;
  depart?: string | undefined;
}

function Apercu({ trace, ouverte, reglages, surDessiner, surTrace, surRando, surChangement, etat, setEtat }: Props & { trace: Trace; ouverte: Ouverte; etat: string; setEtat: (s: string) => void }) {
  const ligne = trace.morceaux[0]!;
  const total = useMemo(() => longueur(ligne), [ligne]);
  const ecarte = useMemo(() => trace.morceaux.slice(1).reduce((s, m) => s + longueur(m), 0), [trace]);
  const [de, setDe] = useState(((ouverte.de ?? 0) / 1000).toFixed(1).replace(/\.0$/, ''));
  const [a, setA] = useState((Math.floor((ouverte.a ?? total) / 100) / 10).toFixed(1));
  const [inverse, setInverse] = useState(false);
  const [marchee, setMarchee] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const gr = numeroGr(trace.ref ?? '') ?? numeroGr(trace.nom);

  async function creer(e: FormEvent) {
    e.preventDefault();
    const debut = Math.max(0, Number(de) * 1000);
    const fin = Math.min(total, Number(a) * 1000);
    if (!(fin - debut >= 200)) return setEtat('Choisissez une portion d’au moins 200 m.');
    if (fin - debut > 400_000) return setEtat('Plus de 400 km : découpez en plusieurs randos.');
    const entiere = debut < 100 && total - fin < 100;
    let portion = entiere ? ligne.slice() : extraire(ligne, debut, fin);
    // Au-delà, ni le partage ni la sauvegarde ne pourraient la relire.
    if (portion.length > POINTS_MAX) return setEtat('Tracé trop détaillé : choisissez une portion plus courte.');
    const journal = marchee && trace.heures ? versJournal('', ligne, trace.heures, entiere ? 0 : debut, entiere ? total : fin) : [];
    setOccupe(true);
    setEtat('Relief et refuges…');
    if (inverse && !marchee) portion = portion.reverse();
    // Altitudes du GPX d'abord, portion comprise : relevées sur place, elles valent mieux qu'un modèle.
    const altitudes = trace.altitudes && extraireProfil(profilDepuisAltitudes(ligne, trace.altitudes), entiere ? 0 : debut, entiere ? total : fin, inverse && !marchee);
    const [profil, pois] = await Promise.allSettled([
      altitudes ? Promise.resolve(altitudes) : profilIgn(portion),
      hebergementsLeLong(portion),
    ]);
    const rando: Randonnee = {
      id: Date.now().toString(36),
      nom: `${trace.nom} (${formaterDistance(longueur(portion))})`,
      creeLe: Date.now(),
      ligne: portion,
      profil: profil.status === 'fulfilled' ? profil.value : [],
      pois: pois.status === 'fulfilled' ? pois.value.pois : [],
      nuits: [],
      manques: [profil.status === 'rejected' ? 'relief' : '', pois.status === 'rejected' ? 'refuges' : pois.value.ignLu ? '' : 'gîtes et campings'].filter(Boolean),
      ...(gr ? { gr } : {}),
      ...(trace.points?.length ? { reperes: reperesDuGpx(portion, trace.points) } : {}),
      ...(journal[0] ? { depart: aujourdHui(new Date(journal[0].date)), etiquettes: [FAITE] } : {}),
      ...(ouverte.depart ?? trace.depart ? { depart: (ouverte.depart ?? trace.depart)! } : {}),
      origine: { source: trace.source, ...(trace.majLe ? { majLe: trace.majLe } : {}) },
      releves: pois.status === 'fulfilled' ? { refuges: Date.now(), ...(pois.value.ignLu ? { logements: Date.now() } : {}) } : {},
    };
    try {
      const gardee = await enregistrerRandonnee(rando);
      if (journal.length) await remplirJournal(journal.map((x) => ({ ...x, rando: rando.id })));
      // Un long itinéraire commencé par un bout se poursuit une autre fois.
      if (ouverte.gr && total > LONG_M && !entiere) await commencerGr(ouverte.gr, ligne, total).catch(noterDans('GR en plusieurs fois'));
      await surChangement();
      surRando(gardee);
      setEtat('');
    } catch (e) {
      noter('créer une rando', e);
      setEtat('Enregistrement impossible : le téléphone manque peut-être de place.');
      setOccupe(false);
    }
  }

  return (
    <form onSubmit={(e) => void creer(e)}>
      <button type="button" className="btn" onClick={() => surTrace(null)}>← Retour</button>
      <h2>{trace.nom}</h2>
      <p>{formaterDistance(total)}</p>
      <LienGr numero={gr} />
      {ecarte > 500 && (
        <p className="alerte">{formaterDistance(ecarte)} ne se raccordent pas au tracé principal (variantes ou trous) et sont laissés de côté. Vérifiez-le sur la carte.</p>
      )}
      {(trace.troncons?.length ?? 0) > 1 && <Troncons trace={trace} ouvert={ecarte > 500} surTrace={surTrace} setEtat={setEtat} />}
      {ouverte.gr && total > LONG_M && (
        <AvancementGr
          gr={ouverte.gr} ligne={ligne} total={total} reprendre={ouverte.reprendre ?? false}
          surChoisir={(debut, fin, sens) => {
            setDe((debut / 1000).toFixed(1));
            setA((Math.floor(fin / 100) / 10).toFixed(1));
            setInverse(sens);
            setEtat(`Choisi : du km ${Math.round(debut / 1000)} au km ${Math.round(fin / 1000)}${sens ? ', à rebours' : ''}. Changez les kilomètres si c’est trop long, puis touchez « Créer ma rando ».`);
          }}
        />
      )}
      <div className="ligne">
        <label>Du km<input type="number" min="0" step="0.1" value={de} onChange={(e) => setDe(e.target.value)} /></label>
        <label>au km<input type="number" min="0" step="0.1" value={a} onChange={(e) => setA(e.target.value)} /></label>
      </div>
      <button type="button" className="btn" onClick={() => surDessiner(trace)}><Icone nom="tracer" />Faire une variante</button>
      {total > LONG_M && (
        <Decoupage
          id={ouverte.id} ligne={ligne} total={total} reglages={reglages}
          surChoisir={(debut, fin) => {
            setDe((debut / 1000).toFixed(1));
            setA((Math.floor(fin / 100) / 10).toFixed(1));
            setEtat(`Morceau choisi : du km ${(debut / 1000).toFixed(1).replace('.', ',')} au km ${(fin / 1000).toFixed(1).replace('.', ',')}. Touchez « Créer ma rando ».`);
          }}
        />
      )}
      {trace.heures && (
        <>
          <label className="coche"><input type="checkbox" checked={marchee} onChange={(e) => setMarchee(e.target.checked)} />Je l’ai déjà marchée, le {new Date(trace.heures.find((h) => h !== null)!).toLocaleDateString('fr-FR', { dateStyle: 'long' })}</label>
          {marchee && <p className="note">Elle comptera dans « Mes randos en chiffres », avec ses heures. À ne pas faire si l’appli l’a déjà enregistrée : elle compterait double.</p>}
        </>
      )}
      {!marchee && <label className="coche"><input type="checkbox" checked={inverse} onChange={(e) => setInverse(e.target.checked)} />Marcher dans l’autre sens</label>}
      <p className="colle bas" role="status">{etat}</p>
      <button className="btn main" disabled={occupe}>{marchee ? 'Ajouter à mes randos' : 'Créer ma rando'}</button>
    </form>
  );
}

function MaRando({ rando, randos, reglages, surDessiner, surReglages, surTrace, surRando, surChangement, surSupprimer, surPartir, surPoser, surCentrer, surProfil }: Props & { rando: Randonnee }) {
  const total = useMemo(() => longueur(rando.ligne), [rando.ligne]);
  const fond = useMemo(() => fondPour(FOND_HORS_LIGNE, rando.ligne), [rando.ligne]);
  const monde = fond !== FOND_HORS_LIGNE;
  const maxTuiles = monde ? MAX_TUILES_MONDE : MAX_TUILES;
  const { gabarit, tuiles } = useMemo(() => tuilesPour(rando.ligne), [rando.ligne]);
  const octets = monde ? OCTETS_PAR_TUILE_MONDE : OCTETS_PAR_TUILE;
  const [cartes, setCartes] = useState('');
  const [avance, setAvance] = useState<number | null>(null);
  const [calquesEnCours, setCalquesEnCours] = useState(false);
  const [arret, setArret] = useState<AbortController | null>(null);
  useEcranAllume(arret !== null);
  const { plus, moins } = denivele(rando.profil.map((x) => x.alt));
  const refuges = rando.pois.filter((x) => x.type === 'refuge');
  const etapes = useMemo(() => etapesDe(rando, reglages), [rando, reglages]);
  const nuits = etapes.length - 1;
  const aReserver = useMemo(() => nuitees(rando, reglages), [rando, reglages]);
  const reserves = resumer(aReserver);
  const longues = etapes.filter((e) => e.temps.heures > reglages.heuresParJour + 0.01).length;
  const [heures, setHeures] = useState(String(reglages.heuresParJour));
  const [proposition, setProposition] = useState('');
  const [actu, setActu] = useState('');
  /** Un échec venu de n'importe quelle partie : montré par-dessus, pas seulement en haut. */
  const [echec, setEchec] = useState('');
  const [enCours, setEnCours] = useState(false);
  // Une réponse qui arrive après « ← Mes randos » ne doit pas rouvrir la rando.
  const affichee = useRef(true);
  useEffect(() => {
    affichee.current = true;
    return () => {
      affichee.current = false;
    };
  }, []);

  // Lieux, échappatoires et relief : lus une fois d'office, dès qu'il y a du réseau.
  const actuelle = useRef({ rando, surRando, surChangement, rafraichir, lireOsm });
  actuelle.current = { rando, surRando, surChangement, rafraichir, lireOsm };
  const tente = useRef(false);
  useEffect(() => {
    const { rando: r, rafraichir: lire } = actuelle.current;
    if (tente.current || !navigator.onLine || (r.lieux && r.releves?.lieux && r.sorties && r.zones && r.gares && r.sommets && r.estives && r.voirie && r.releves?.logements && r.releves.relief && r.releves.reseau)) return;
    tente.current = true;
    void lire();
  }, []);

  const [achats, setAchats] = useState<'' | 'lecture' | 'echec'>('');
  async function lireCommerces() {
    setAchats('lecture');
    try {
      const maj = await actualiserCommerces(rando.id);
      await surChangement();
      if (!affichee.current) return;
      if (maj) surRando(maj);
      setAchats('');
    } catch (e) {
      noter('commerces', e);
      if (affichee.current) setAchats('echec');
    }
  }
  const [chemin, setChemin] = useState<'' | 'lecture' | 'echec'>('');
  async function lireDifficulte() {
    setChemin('lecture');
    try {
      const maj = await actualiserDifficulte(rando.id);
      await surChangement();
      if (!affichee.current) return;
      if (maj) surRando(maj);
      setChemin('');
    } catch (e) {
      noter('difficulté', e);
      if (affichee.current) setChemin('echec');
    }
  }
  const [garer, setGarer] = useState<'' | 'lecture' | 'echec'>('');
  async function lireParkings() {
    setGarer('lecture');
    try {
      const maj = await actualiserParkings(rando.id);
      await surChangement();
      if (!affichee.current) return;
      if (maj) surRando(maj);
      setGarer('');
    } catch (e) {
      noter('parkings', e);
      if (affichee.current) setGarer('echec');
    }
  }
  const [balisage, setBalisage] = useState<'' | 'lecture' | 'echec'>('');
  async function lireBalisage() {
    setBalisage('lecture');
    try {
      const maj = await actualiserBalises(rando.id);
      await surChangement();
      if (!affichee.current) return;
      if (maj) surRando(maj);
      setBalisage('');
    } catch (e) {
      noter('sentiers balisés', e);
      if (affichee.current) setBalisage('echec');
    }
  }
  /** L'une après l'autre : ce sont les mêmes serveurs, vite débordés. */
  async function lireOsm() {
    if (achats !== 'lecture' && (!rando.commerces || !rando.services || !rando.arrets || !rando.releves?.contacts || perimes(rando.releves?.commerces))) await lireCommerces();
    if (affichee.current && chemin !== 'lecture' && (!rando.difficulte || perimes(rando.releves?.sentiers))) await lireDifficulte();
    if (affichee.current && garer !== 'lecture' && (!rando.parkings || perimes(rando.releves?.parkings))) await lireParkings();
    if (affichee.current && balisage !== 'lecture' && perimes(rando.releves?.balises)) await lireBalisage();
  }
  const achatsTentes = useRef(false);
  useEffect(() => {
    if (achatsTentes.current || !navigator.onLine || (actuelle.current.rando.commerces && actuelle.current.rando.services && actuelle.current.rando.difficulte && actuelle.current.rando.parkings && actuelle.current.rando.releves?.balises)) return;
    achatsTentes.current = true;
    void actuelle.current.lireOsm();
  }, []);

  const { ligne } = useFigee(rando);
  const alertes = useBulletins(ligne);
  // À la minute : assez pour les alertes, sans redessiner à chaque geste.
  const suivi = { rando, alertes, dernier: etapes.at(-1)!.date, maintenant: Math.floor(Date.now() / 60_000) * 60_000 };
  const avalanches = useMemo(() => direAvalanches(alertes, suivi.maintenant), [alertes, suivi.maintenant]);
  const [relief, setRelief] = useState<Relief | null>(null);
  useEffect(() => {
    let abandonne = false;
    void lireRelief(ligne).then((r) => !abandonne && setRelief(r)).catch(noterDans('relief gardé'));
    return () => {
      abandonne = true;
    };
  }, [ligne, rando.releves?.relief]);

  // Pentes : calculées une fois le relief complet, sans réseau.
  useEffect(() => {
    if (!relief || !rando.releves?.relief || rando.pentes) return;
    let abandonne = false;
    void chercherPentes(relief, ligne).then(async (pentes) => {
      if (abandonne) return;
      actuelle.current.surRando({ ...actuelle.current.rando, pentes });
      await modifierRandonnee(rando.id, () => ({ pentes }));
      await actuelle.current.surChangement();
    }).catch(noterDans('pentes'));
    return () => {
      abandonne = true;
    };
  }, [relief, ligne, rando.id, rando.releves?.relief, rando.pentes]);

  function modifier(changement: Partial<Randonnee>) {
    surRando({ ...rando, ...changement }); // tout de suite : une case contrôlée par React reviendrait sinon en arrière
    void modifierRandonnee(rando.id, () => changement).then(surChangement).catch((e) => {
      noter('modifier la rando', e);
      setEchec('Enregistrement impossible : le téléphone manque peut-être de place.');
    });
  }

  const ouvrirNouvelle = useCallback(async (r: Randonnee) => {
    const gardee = await enregistrerRandonnee(r);
    await surChangement();
    surRando(gardee);
  }, [surChangement, surRando]);

  const rivieres = useRivieres(rando, modifier);
  const passe = usePasse(rando.id);
  /** Montrée comme un tracé neuf : la rando d'origine reste dans la liste. */
  const ouvrirVariante = (t: Trace) => {
    surRando(null);
    surTrace(t);
  };

  const choisirNuit = (id: string, oui: boolean) => {
    const nuits = oui ? [...rando.nuits, id] : rando.nuits.filter((x) => x !== id);
    modifier(id.startsWith(PREFIXE_BIVOUAC) ? { nuits, pois: garderBivouacs(rando.pois, [], nuits) } : { nuits });
  };

  const compterNuits = (id: string, n: number) =>
    modifier({ nuits: [...rando.nuits.filter((x) => x !== id), ...Array<string>(n).fill(id)] });

  function proposer() {
    const h = Number(heures);
    if (!(h >= 2 && h <= 14)) return setProposition('Choisissez entre 2 et 14 heures.');
    const choix = { ...reglages, heuresParJour: h };
    surReglages(choix);
    if (rando.nuits.length && !confirm('Remplacer les nuits déjà cochées ?')) return;
    if (choix.tente) {
      const { nuits, depasse, pois } = proposerTente(rando, choix, relief);
      modifier({ nuits, pois });
      const bivouacs = nuits.filter((n) => n.startsWith(PREFIXE_BIVOUAC)).length;
      return setProposition(
        [
          nuits.length ? `${nuits.length} nuit(s) proposée(s), dont ${bivouacs} en bivouac. Un point sur la carte n’est pas une place réservée : cherchez un endroit plat à côté, et lisez la règle sous chaque étape.` : `Faisable en une journée de moins de ${h} h.`,
          depasse ? `Impossible de rester sous ${h} h chaque jour : voir les étapes marquées.` : '',
          relief ? '' : 'Relief pas encore lu : l’appli n’a pas pu écarter les pentes.',
        ].filter(Boolean).join(' '),
      );
    }
    const { nuits, depasse } = proposerNuits(rando.profil, rando.pois, total, choix);
    modifier({ nuits });
    setProposition(
      depasse
        ? `Les refuges et gîtes connus ne permettent pas de rester sous ${h} h chaque jour : voir les étapes marquées.`
        : nuits.length
          ? `${nuits.length} nuit(s) proposée(s), en refuge gardé ou en gîte si possible (jamais en camping). Cochez ou décochez pour ajuster.`
          : `Faisable en une journée de moins de ${h} h.`,
    );
  }

  async function rafraichir() {
    setEnCours(true);
    setActu('Lecture des refuges, lieux, échappatoires, zones réglementées, gares, relief et météo…');
    try {
      const bilan = await actualiser(rando.id, (r) => affichee.current && surRando(r));
      if (!bilan) return;
      await surChangement();
      if (!affichee.current) return;
      surRando(bilan.rando);
      setActu(
        [
          bilan.echecs.length ? `Non mis à jour : ${bilan.echecs.join(', ')}. Réessayez plus tard, avec du réseau.` : '✓ Refuges, lieux, échappatoires, zones réglementées, gares, relief et météo enregistrés sur le téléphone.',
          bilan.retirees.length ? `Nuit retirée, refuge fermé ou supprimé : ${bilan.retirees.join(', ')}.` : '',
        ].join(' ').trim(),
      );
    } catch (e) {
      noter('actualiser', e);
      setActu('Mise à jour impossible.');
    } finally {
      setEnCours(false);
    }
  }

  async function telechargerCartes() {
    const controle = new AbortController();
    setArret(controle); // d'abord : un second appui ne doit pas lancer deux téléchargements
    // Tout est dans le « try » : une préparation ratée laisserait sinon les boutons bloqués.
    try {
      if (!(await assezDePlace(gabarit, tuiles, octets))) return;
      setCartes('');
      setAvance(0);
      const bilan = await telechargerLot(rando.id, gabarit, tuiles, controle.signal, setAvance);
      if (!bilan) return setCartes(direBilan(null, tuiles.length));
      // Relue : les nuits ont pu changer pendant le téléchargement.
      const maj = await modifierRandonnee(rando.id, ({ releves }) => ({ cartes: bilan.faites === tuiles.length, releves: { ...releves, cartes: Date.now() } }));
      if (maj) {
        await surChangement();
        surRando(maj);
      }
      if (!controle.signal.aborted) void rafraichir(); // dernière occasion avant de partir : refuges et météo du jour
      setCartes(direBilan(bilan, tuiles.length));
    } catch (e) {
      noter('téléchargement des cartes', e);
      setCartes('Téléchargement interrompu : le téléphone manque peut-être de place. Relancez pour compléter.');
    } finally {
      setAvance(null);
      setArret(null);
    }
  }

  async function retirerCartes() {
    if (!confirm('Supprimer les cartes hors ligne de cette rando ? La rando elle-même est gardée.')) return;
    setCartes('Suppression…');
    try {
      await supprimerCartes(rando.id);
      const maj = await modifierRandonnee(rando.id, ({ releves }) => ({ cartes: undefined, releves: { ...releves, cartes: undefined } }));
      await surChangement();
      if (maj) surRando(maj);
      setCartes('');
    } catch (e) {
      noter('suppression des cartes', e);
      setCartes('Suppression impossible. Réessayez.');
    }
  }

  // Place prise par l'appli : relue après chaque téléchargement ou suppression.
  const [place, setPlace] = useState('');
  const [manquantes, setManquantes] = useState<number | null>(null);
  const [fragile, setFragile] = useState(false);
  useEffect(() => {
    if (arret) return;
    let abandonne = false;
    void compterManquantes(gabarit, tuiles).then((n) => !abandonne && setManquantes(n)).catch(noterDans('compte des cartes'));
    void navigator.storage?.persisted?.().then((garde) => !abandonne && setFragile(!garde)).catch(() => {});
    return () => {
      abandonne = true;
    };
  }, [arret, cartes, gabarit, tuiles, rando.cartes]);
  const presentes = manquantes === null ? 0 : tuiles.length - manquantes;
  useEffect(() => {
    void navigator.storage?.estimate?.().then(({ usage, quota }) => {
      if (usage === undefined || !quota) return;
      // Chrome annonce « occupé + un nombre rond de Gio », jusqu'à 10, même téléphone plein : ce chiffre tromperait.
      const libre = (quota - usage) % 2 ** 30 === 0 ? '' : ` ; encore ${direPoids(Math.max(0, quota - usage))} au plus`;
      setPlace(`L’appli occupe ${direPoids(usage)}${libre}.`);
    }).catch(() => {});
  }, [arret, cartes, rando.cartes]);

  return (
    <>
      {echec && <p className="colle haut" role="alert">{echec} <button type="button" className="btn" onClick={() => setEchec('')}>OK</button></p>}
      <button type="button" className="btn" onClick={() => surRando(null)} disabled={arret !== null || calquesEnCours}>← Mes randos</button>
      <Ranger rando={rando} randos={randos} surModifier={modifier} />
      {rando.profil.some((x) => x.alt !== null)
        ? (
          <>
            <dl className="chiffres">
              <div><dt>Distance</dt><dd>{formaterDistance(total)}</dd></div>
              <div><dt>Montée</dt><dd>+ {plus.toLocaleString('fr-FR')} m</dd></div>
              <div><dt>Descente</dt><dd>− {moins.toLocaleString('fr-FR')} m</dd></div>
              <ChiffresRando etapes={etapes} difficulte={rando.difficulte} aDecouper={!nuits && longues > 0} />
            </dl>
            <RaisonRando etapes={etapes} difficulte={rando.difficulte} total={total} aDecouper={!nuits && longues > 0} />
            {rando.profil.some((x) => x.alt === null) && <p className="alerte">Altitudes inconnues par endroits : dénivelé et durées sous-estimés.</p>}
            <Profil profil={rando.profil} surPoint={surProfil} />
          </>
        )
        : <p className="alerte">{formaterDistance(total)}. Altitudes inconnues : les durées ne tiennent pas compte des montées.</p>}
      {rando.manques.length > 0 && <p className="alerte">Non obtenu : {rando.manques.join(', ')}. Touchez « Actualiser les données » avec du réseau.</p>}
      <div className="ligne">
        <button type="button" className="btn main" onClick={surPartir}>Partir : passer en mode En rando</button>
        <button type="button" className="btn" onClick={() => { void rafraichir(); void lireOsm(); }} disabled={enCours || arret !== null}>Actualiser les données</button>
      </div>
      <p role="status">{actu}</p>
      <Changements rando={rando} etapes={etapes} alertes={alertes} />
      <AvantDepart passe={passe} rando={rando} reglages={reglages} alertes={alertes} manquantes={arret ? null : manquantes} tropGrand={tuiles.length > maxTuiles} message={[cartes, actu].filter(Boolean).join(' ')} occupe={enCours || arret !== null} surCartes={() => void telechargerCartes()} surActualiser={() => void rafraichir()} />
      <Partie rando={rando.id} id="prep-alertes" icone="alerte" titre="Alertes du jour" resume={resumerAlertes(suivi)}><Alertes {...suivi} /></Partie>

      <Partie rando={rando.id} id="prep-nuits" icone="nuit" titre="Mes nuits" resume={nuits ? `${nuits} nuit${nuits > 1 ? 's' : ''} prévue${nuits > 1 ? 's' : ''}` : refuges.length ? `aucune choisie, ${refuges.length} endroits connus` : 'aucun endroit connu'} ouverte={!nuits}>
        <div className="ligne">
          <label>Marche par jour (h)<input type="number" min="2" max="14" step="0.5" value={heures} onChange={(e) => setHeures(e.target.value)} /></label>
          <button type="button" className="btn main" onClick={proposer} disabled={!reglages.tente && refuges.length === 0}>Proposer mes nuits</button>
        </div>
        <label className="coche"><input type="checkbox" checked={reglages.tente} onChange={(e) => { surReglages({ ...reglages, tente: e.target.checked }); setProposition(''); }} /><span>⛺ Je dors sous la tente<small className="note"> campings et bivouacs d’abord, refuge en dernier recours</small></span></label>
        {proposition && <p role="status">{proposition}{' '}{rando.nuits.length > 0 && <button type="button" className="btn" onClick={() => allerA('prep-etapes')}>Voir mes étapes</button>}</p>}
        {reglages.tente && <InterditsLocaux rando={rando} />}
        {reglages.tente && <AjouterBivouac rando={rando} reglages={reglages} total={total} surAjouter={(b) => modifier({ nuits: [...rando.nuits.filter((n) => n !== b.id), b.id], pois: garderBivouacs(rando.pois, [b], [...rando.nuits, b.id]) })} />}
        {refuges.some((r) => !r.fiche && !estBivouac(r)) && <p className="note">Fiches pas encore enregistrées : touchez « Actualiser les données » en haut.</p>}
        <ul className="liste">
          {refuges.length === 0 && <li className="note">Aucun refuge à moins de 500 m, ni gîte ou camping à moins de 1 km.</li>}
          {refuges.map((r) => (
            <li key={r.id}>
              <label className="coche">
                <input type="checkbox" checked={rando.nuits.includes(r.id)} onChange={(e) => choisirNuit(r.id, e.target.checked)} />
                <span><strong>{r.nom}</strong><small>km {(r.d / 1000).toFixed(1)} · {r.detail}{!vientDeLIgn(r) && !estBivouac(r) && ` · à ${Math.round(r.ecart)} m`}</small></span>
              </label>
              {rando.nuits.includes(r.id) && !estBivouac(r) && (
                <label className="sejour">
                  Sur place{' '}
                  <select value={rando.nuits.filter((x) => x === r.id).length} onChange={(e) => compterNuits(r.id, Number(e.target.value))} aria-label={`Nuits à ${r.nom}`}>
                    {Array.from({ length: MAX_NUITS_SUR_PLACE }, (_, i) => <option key={i} value={i + 1}>{i === 0 ? '1 nuit' : `${i + 1} nuits, ${i} jour${i > 1 ? 's' : ''} de repos`}</option>)}
                  </select>
                </label>
              )}
              {estBivouac(r) ? <p><AvisBivouac rando={rando} d={r.d} reglages={reglages} /></p> : <FicheRefuge poi={r} />}
            </li>
          ))}
        </ul>
      </Partie>
      {aReserver.length > 0 && (
        <Partie rando={rando.id} id="prep-reservations" icone="fichier" titre="Mes réservations" resume={reserves.total ? `${reserves.faites} sur ${reserves.total}${reserves.decalees.length ? ' · ⚠ jour à revoir' : ''}` : 'rien à réserver'} alerte={reserves.decalees.length > 0}>
          <Reservations rando={rando} liste={aReserver} surModifier={modifier} />
        </Partie>
      )}
      <Partie rando={rando.id} id="prep-etapes" icone="etapes" titre="Mes étapes" resume={!nuits && longues ? 'à découper : choisissez vos nuits' : `${etapes.length} jour${etapes.length > 1 ? 's' : ''}${longues ? ` · ⚠ ${longues} de plus de ${reglages.heuresParJour} h` : ''}`} alerte={longues > 0} ouverte={nuits > 0}>
        <div className="ligne">
          <label>Départ à<input type="time" value={rando.heureDepart ?? '08:00'} onChange={(e) => e.target.value && modifier({ heureDepart: e.target.value })} /></label>
          <label>Départ le<input type="date" value={rando.depart ?? aujourdHui()} onChange={(e) => e.target.value && modifier({ depart: e.target.value })} /></label>
        </div>
        <QuelJour rando={rando} reglages={reglages} surChoisir={(depart) => modifier({ depart })} />
        <Etapes rando={rando} reglages={reglages} relief={relief} />
        <PlansB rando={rando} etapes={etapes} reglages={reglages} surPlans={(plansB) => modifier({ plansB })} surVariante={ouvrirVariante} />
        <DepartAuFrais rando={rando} etapes={etapes} />
        <details className="fiche"><summary>Allure du groupe</summary><AlluresTypes reglages={reglages} surReglages={surReglages} /><p className="note">Change les temps de toutes vos randos.</p></details>
        <button type="button" className="btn" onClick={() => telechargerFichier(`${nomFichier(rando.nom)}.ics`, ecrireAgenda(rando, etapes), 'text/calendar')}>Ajouter les étapes à mon agenda</button>
      </Partie>
      <Partie rando={rando.id} id="prep-cartes" icone="carte" titre="Cartes hors ligne" resume={avance !== null ? `téléchargement, ${Math.floor((100 * avance) / tuiles.length)} %` : manquantes === null ? undefined : manquantes === 0 ? '✓ sur le téléphone' : `${presentes ? 'incomplètes' : 'pas téléchargées'}, ${direPoids(manquantes * octets)}`} alerte={!arret && presentes > 0 && !!manquantes}>
        <p>{tuiles.length} images, environ {Math.ceil((tuiles.length * octets) / 1e6)} Mo.{!arret && manquantes === 0 && ' ✓ Toutes sur le téléphone.'}{place && <small className="note"> {place}</small>}</p>
        {!arret && !cartes && manquantes !== null && manquantes > 0 && (rando.cartes !== undefined || presentes > tuiles.length / 10) && (
          <p className="alerte" role="status">⚠ {presentes ? `${presentes} images sur ${tuiles.length}` : 'Les cartes ne'} sont {presentes ? '' : 'pas '}sur le téléphone : la carte aura des trous. Relancez le téléchargement.</p>
        )}
        {!arret && manquantes === 0 && fragile && <p className="note">Le téléphone peut les effacer s’il manque de place. Ajoutez l’appli à l’écran d’accueil pour l’éviter, et revérifiez ici avant de partir.</p>}
        {tuiles.length > maxTuiles ? (
          <p className="alerte">Trop grand (maximum {maxTuiles} images). Réduisez la portion.</p>
        ) : (
          <div className="ligne">
            <button type="button" className="btn main" onClick={() => void telechargerCartes()} disabled={arret !== null || calquesEnCours}>Télécharger les cartes</button>
            {!arret && (rando.cartes !== undefined || cartes !== '' || presentes > tuiles.length / 10) && <button type="button" className="btn" onClick={() => void retirerCartes()}>Supprimer les cartes</button>}
            {arret && <button type="button" className="btn" onClick={() => arret.abort()}>Arrêter</button>}
          </div>
        )}
        {avance !== null && <><progress max={tuiles.length} value={avance} /><p>{avance} / {tuiles.length}</p></>}
        <p role="status">{cartes}</p>
        <p className="note" role="status">
          🥾 Sentiers balisés (GR, PR) à moins de 2 km du tracé :{' '}
          {balisage === 'lecture' ? 'lecture, jusqu’à quelques minutes pour une longue rando…' : (
            <>
              {rando.releves?.balises
                ? `✓ sur le téléphone, lus le ${new Date(rando.releves.balises).toLocaleDateString('fr-FR')}. À cocher dans « Calques ».${balisage === 'echec' ? ' Mise à jour impossible : OpenStreetMap ne répond pas.' : ''}`
                : balisage === 'echec' ? 'non lus, OpenStreetMap ne répond pas.' : 'pas encore sur le téléphone.'}{' '}
              {(balisage === 'echec' || !rando.releves?.balises) && <button type="button" className="btn" onClick={() => void lireBalisage()}>{balisage === 'echec' ? 'Réessayer' : 'Enregistrer'}</button>}
            </>
          )}
        </p>
        <CalquesHors rando={rando} occupe={arret !== null} surOccupe={setCalquesEnCours} />
      </Partie>
      <Partie rando={rando.id} id="prep-chemin" icone="chemin" titre="En chemin" resume={[rando.lieux && `${rando.lieux.length} lieux`, achats === 'lecture' ? 'lecture des commerces…' : rando.commerces ? `${rando.commerces.length} commerces` : achats === 'echec' && 'commerces non lus'].filter(Boolean).join(', ') || 'pas encore lu'}>
        <h4 id="prep-lieux">À voir, et points d’eau</h4>
        {rando.lieux ? <Lieux lieux={rando.lieux} /> : <p className="note">{enCours ? 'Recherche…' : 'Pas encore lus : touchez « Actualiser les données » en haut, avec du réseau.'}</p>}
        <h4>Manger</h4>
        <Nourriture rando={rando} reglages={reglages} surReglages={surReglages} />
        {rando.commerces && (
          <Ravitaillement
            commerces={rando.commerces} signalements={rando.signalements} luLe={rando.releves?.commerces} total={total}
            surSignalements={(signalements) => modifier({ signalements })}
            surRevoir={async (h) => {
              const r = await revoirVillage(rando.id, h);
              await surChangement();
              if (r && affichee.current) surRando(r.rando);
              return r?.texte ?? '';
            }}
          />
        )}
        {achats === 'lecture' && <p className="note" role="status">🛒 Lecture des commerces et des arrêts de car : jusqu’à une minute, le service est souvent débordé…</p>}
        {achats === 'echec' && (
          <p className="note" role="status">
            🛒 Commerces non lus : le service d’OpenStreetMap ne répond pas.{rando.commerces ? ' L’ancienne liste est gardée.' : ''}{' '}
            <button type="button" className="btn" onClick={() => void lireCommerces()}>Réessayer</button>
          </p>
        )}
        <Especes rando={rando} reglages={reglages} />
        <div id="prep-difficulte">
          <h4>Difficulté et passages délicats</h4>
          <Difficulte donnees={rando.difficulte} total={total} etat={chemin} surLire={() => void lireDifficulte()} />
        </div>
        <div id="prep-vigilance"><h4>Points de vigilance</h4><Vigilances rando={rando} etapes={etapes} reglages={reglages} surPoser={surPoser} surVariante={ouvrirVariante} /></div>
        {!loinDeFrance(rando.ligne) && <><h4>Niveau des rivières</h4><NiveauRivieres rivieres={rando.rivieres} relecture={rivieres} /></>}
        {(rando.zones || rando.pentes || rando.estives) && <h4>Attention</h4>}
        {rando.zones && <Zones zones={rando.zones} />}
        {rando.estives && (rando.estives.length > 0 || alertes.territoires?.departements.length !== 0) && <Troupeaux estives={rando.estives} />}
        {rando.pentes && <PentesRaides pentes={rando.pentes} avalanches={avalanches} />}
      </Partie>
      <Partie rando={rando.id} id="prep-prevenir" icone="partage" titre="Prévenir un proche" resume={rappel(rando.prevenu) ? `sans nouvelles : secours le ${direInstant(new Date(rando.prevenu!))}` : 'itinéraire, retour prévu, quand s’inquiéter'}>
        <Prevenir key={rando.id} rando={rando} reglages={reglages} surModifier={modifier} />
      </Partie>
      <Partie rando={rando.id} id="prep-reperes" icone="repere" titre="Mes repères" resume={rando.reperes?.length ? `${rando.reperes.length} posé${rando.reperes.length > 1 ? 's' : ''}` : 'bivouac, source, danger : à noter soi-même'}>
        <Reperes key={rando.id} rando={rando} surModifier={modifier} surPoser={surPoser} surCentrer={surCentrer} />
      </Partie>
      <div id="prep-acces"><Acces rando={rando} reglages={reglages} total={total} surCreer={ouvrirNouvelle} /><Voiture rando={rando} etat={garer} surLire={() => void lireParkings()} /></div>
      <div id="prep-sac"><Sac rando={rando} reglages={reglages} surModifier={modifier} /></div>
      <Partie rando={rando.id} id="prep-fichiers" icone="fichier" titre="Fichiers et sources" resume="variante, GPX, imprimer, partager, retirer">
        <button type="button" className="btn" disabled={arret !== null || calquesEnCours} onClick={() => surDessiner({ nom: rando.nom.replace(/ \([\d\s,.]+ k?m\)$/, ''), source: rando.origine?.source ?? 'gpx', morceaux: [rando.ligne], ...(rando.gr ? { ref: `GR ${rando.gr}` } : {}) })}><Icone nom="tracer" />Faire une variante</button>
        <LienGr numero={rando.gr ?? numeroGr(rando.nom)} />
        <ExportGpx rando={rando} etapes={etapes} />
        <div className="ligne">
          <button type="button" className="btn" onClick={() => void ouvrirNouvelle(dupliquer(rando)).catch((e) => { noter('dupliquer', e); setEchec('Copie impossible : le téléphone manque peut-être de place.'); })}>Dupliquer</button>
          <button type="button" className="btn" onClick={() => window.print()}>Imprimer la fiche</button>
          <button type="button" className="btn" onClick={() => telechargerFichier(`${nomFichier(rando.nom)}.rando.json`, ecrirePartage(rando), 'application/json')}>Partager par fichier</button>
          <button type="button" className="btn" disabled={arret !== null || calquesEnCours} onClick={() => confirm('Mettre cette rando à la corbeille ? Ses cartes sont effacées ; sa trace et ses photos y restent 30 jours.') && void surSupprimer(rando.id).catch((e) => {
            noter('retirer une rando', e);
            setEchec('Suppression incomplète. Réessayez.');
          })}>Retirer</button>
        </div>
        <PartagerLien rando={rando} />
        <Sources rando={rando} />
      </Partie>
      <FichePapier rando={rando} reglages={reglages} />
      <p className="note">Temps sans les pauses. Réservez et vérifiez l’ouverture des refuges. En montagne enneigée, consultez le bulletin d’avalanche de Météo-France.</p>
    </>
  );
}
