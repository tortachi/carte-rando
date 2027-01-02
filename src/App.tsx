// Écran principal : bascule entre « Préparer » et « En rando », carte commune aux deux.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Barriere from './components/Barriere';
import Calques from './components/Calques';
import { useEnLigne } from './hooks/useEnLigne';
import { reliefFinGarde } from './lib/cartes';
import { finesseUtile } from './lib/finesse';
import ChercherLieu from './components/ChercherLieu';
import Icone from './components/Icone';
import Mesure from './components/Mesure';
import Carte from './components/Map';
import CarnetRando from './components/CarnetRando';
import Dessiner from './components/Dessiner';
import Navigation from './components/Navigation';
import Poignee from './components/Poignee';
import Preparation from './components/Preparation';
import Secours from './components/Secours';
import { useCarnet } from './hooks/useCarnet';
import { useDessin, type Brouillon } from './hooks/useDessin';
import { useMiseAJour } from './hooks/useMiseAJour';
import { useBalises } from './hooks/useBalises';
import { useSuivi } from './hooks/useSuivi';
import { recente } from './lib/etat';
import type { Releve } from './lib/gps';
import { relier } from './lib/relier';
import { CALQUES_PAR_DEFAUT, lireChoix, type CalqueId, type ChoixCalques } from './lib/calques';
import * as db from './lib/db';
import { useFigee } from './hooks/useFigee';
import { autoriserBoussole } from './lib/boussole';
import { noter, noterDans } from './lib/erreurs';
import { PARAMETRE_RECU, prendreRecus } from './lib/recus';
import { contientLien, LIEN_ABIME, lireLien } from './lib/lien';
import { assainir } from './lib/partage';
import { demanderSansRando, sansRando } from './lib/relance';
import { viderReserve } from './lib/reserve';
import type { Vue } from './lib/ensemble';
import { longueur, positionA } from './lib/geo';
import { couperTrace } from './lib/gpx';
import { verifierCartes } from './lib/cartes';
import { FOND_EN_LIGNE, FOND_MARCHE, fondPour } from './lib/fonds';
import { REGLAGES_PAR_DEFAUT, type Lieu, type PoiSurTrace, type Position, type Randonnee, type Reglages, type Repere, type Sortie, type Trace } from './types';

type Mode = 'preparer' | 'marche';
/** Au-delà, la dernière position date d'une autre sortie. */
const POSITION_AFFICHEE_MS = 48 * 3_600_000;
const AUCUN_POI: PoiSurTrace[] = [];
const AUCUN_LIEU: Lieu[] = [];
const AUCUNE_SORTIE: Sortie[] = [];
const AUCUN_REPERE: Repere[] = [];
const AUCUN_POINT: Position[] = [];
const AUCUN_TRACE: Position[][] = [];

// Chargée à la demande : la 3D pèse plus lourd que tout le reste de l'appli.
const Vue3D = lazy(() =>
  import('./components/Vue3D').catch(() => ({
    default: ({ surFermer }: { surFermer: () => void }) => (
      <div className="vue3d" role="alert">
        <p className="etat3d">La vue 3D n’a pas pu se charger. Rechargez l’appli.</p>
        <div className="ligne commandes"><button type="button" className="btn main" onClick={surFermer}>Fermer</button></div>
      </div>
    ),
  })),
);

export default function App() {
  const [mode, setMode] = useState<Mode>('preparer');
  const [trace, setTrace] = useState<Trace | null>(null);
  const [rando, setRando] = useState<Randonnee | null>(null);
  const [randos, setRandos] = useState<Randonnee[]>([]);
  const [reglages, setReglages] = useState<Reglages>(REGLAGES_PAR_DEFAUT);
  const [calques, setCalques] = useState<ChoixCalques>(CALQUES_PAR_DEFAUT);
  const [comparees, setComparees] = useState<[Randonnee, Randonnee] | null>(null);
  /** Chemin choisi pour retrouver le tracé. */
  const [retour, setRetour] = useState<Position[] | null>(null);
  const montrerRetour = useCallback((l: Position[] | null) => {
    setRetour(l);
    if (l) setSuivre(false); // tout le chemin d'abord ; « Recentrer » ramène à la position
  }, []);
  const [avisFond, setAvisFond] = useState(false);
  /** Calques dont des images manquent à l'écran. */
  const [manques, setManques] = useState<('relief' | 'pentesIgn')[]>([]);
  const surManque = useCallback((id: 'relief' | 'pentesIgn', oui: boolean) => setManques((m) => (m.includes(id) === oui ? m : oui ? [...m, id] : m.filter((x) => x !== id))), []);
  const [curseur, setCurseur] = useState<Position | null>(null);
  /** Points touchés pendant une mesure ; null quand on ne mesure pas. */
  const [mesure, setMesure] = useState<Position[] | null>(null);
  const [ensemble, setEnsemble] = useState<Vue[] | null>(null);
  const [recherche, setRecherche] = useState(false);
  const [suivre, setSuivre] = useState(true);
  const [orientee, setOrientee] = useState(false);
  const [avisBoussole, setAvisBoussole] = useState('');
  const [en3D, setEn3D] = useState(false);
  const [panne, setPanne] = useState(false);
  const suivi = useSuivi(rando, reglages);
  const carnet = useCarnet(rando);
  const miseAJour = useMiseAJour();
  const dessin = useDessin();
  const [centre, setCentre] = useState<{ position: Position } | null>(null);
  /** Un repère attend qu'on touche la carte. */
  const [pose, setPose] = useState<((p: Position) => void) | null>(null);
  const surPoser = useCallback((f: ((p: Position) => void) | null) => setPose(() => f), []);
  const surCentrer = useCallback((position: Position) => {
    setSuivre(false);
    setCentre({ position });
  }, []);
  /** Parcours écrit dans l'adresse d'ouverture : à montrer, ou « abime ». */
  const [recu] = useState(() => {
    if (!contientLien(location.hash)) return null;
    try {
      return lireLien(location.hash);
    } catch (e) {
      noter('lien reçu', e);
      return 'abime' as const;
    }
  });
  /** L'appli s'ouvre pour un fichier envoyé par « Partager » (Android). */
  const [partage] = useState(() => new URLSearchParams(location.search).has(PARAMETRE_RECU));
  const [recus, setRecus] = useState<File[] | null>(null);
  const surRecusLus = useCallback(() => setRecus(null), []);
  const [avisLien, setAvisLien] = useState(recu === 'abime');

  /** Écriture sans attente : un échec est dit, jamais passé sous silence. */
  const garder = (quoi: string, ecriture: Promise<unknown>) => void ecriture.catch((e) => {
    noter(quoi, e);
    setPanne(true);
  });

  const recharger = useCallback(async () => setRandos(await db.listerRandonnees()), []);

  // Un tracé commencé, fermé avant la fin, se reprend plus tard.
  const [brouillon, setBrouillon] = useState(false);
  useEffect(() => {
    if (!dessin.actif) void db.lireValeur<Brouillon | null>('dessin').then((b) => setBrouillon(Boolean(b?.dessin?.points?.length)), noterDans('tracé commencé'));
  }, [dessin.actif]);

  // Téléphone plein à ras bord : la base ne répond ni oui ni non. Mieux vaut le dire qu'une liste vide.
  const [muette, setMuette] = useState(false);

  // Au lancement, on reprend là où l'on en était, même sans réseau.
  useEffect(() => {
    const attente = setTimeout(() => setMuette(true), 6000);
    void (async () => {
      await recharger();
      clearTimeout(attente);
      setMuette(false);
      void db.viderVieilleCorbeille().catch(noterDans('corbeille'));
      void viderReserve(); // laissée par un téléchargement coupé net
      setReglages(await db.lireReglages());
      setCalques(lireChoix(await db.lireValeur('calques')));
      if (sansRando()) {
        await db.ecrireValeur('mode', 'preparer');
        await db.ecrireValeur('active', null);
        return;
      }
      // La rando en cours et le mode restent notés : on les retrouve à la prochaine ouverture.
      if (recu && recu !== 'abime') return setTrace(recu);
      if (partage) {
        history.replaceState(null, '', location.pathname);
        return setRecus(await prendreRecus());
      }
      const id = await db.lireValeur<string>('active');
      const gardee = id ? await db.lireRandonnee(id) : undefined;
      const active = gardee && assainir(gardee);
      if (!active) return;
      setRando(active);
      if ((await db.lireValeur<Mode>('mode')) === 'marche') setMode('marche');
    })().catch((e) => {
      noter('ouverture', e);
      clearTimeout(attente);
      setPanne(true);
    });
    return () => clearTimeout(attente);
  }, [recharger, recu, partage]);

  // Un lien touché alors que l'appli est déjà ouverte. Le tracé à la main est gardé.
  useEffect(() => {
    if (recu) history.replaceState(null, '', location.pathname + location.search);
    const relire = () => {
      if (contientLien(location.hash)) location.reload();
    };
    addEventListener('hashchange', relire);
    return () => removeEventListener('hashchange', relire);
  }, [recu]);

  const ouverte = useRef(rando);
  ouverte.current = rando;
  // Un peu après l'ouverture, pour ne pas ralentir l'affichage.
  useEffect(() => {
    if (!rando?.cartes) return;
    const attente = setTimeout(() => {
      if (!ouverte.current) return;
      void verifierCartes(ouverte.current).then((r) => {
        if (!r) return;
        setRando((actuelle) => (actuelle?.id === r.id ? { ...actuelle, cartes: false } : actuelle));
        return recharger();
      }).catch(noterDans('contrôle des cartes'));
    }, 1000);
    return () => clearTimeout(attente);
  }, [rando?.id, rando?.cartes, mode, recharger]);

  // « En rando » touché sans rando ouverte : dire quoi faire, jusqu'à ce que l'écran change.
  const [avisRando, setAvisRando] = useState(false);
  useEffect(() => setAvisRando(false), [rando?.id, trace, dessin.actif]);

  const choisirMode = (m: Mode) => {
    setPose(null);
    if (m === 'preparer') {
      suivi.arreter();
    }
    setSuivre(true);
    setMode(m);
    garder('mode', db.ecrireValeur('mode', m));
  };

  const quitterOrientation = useCallback((avis = '') => {
    setOrientee(false);
    setAvisBoussole(avis);
  }, []);
  // Sans position, la carte ne saurait pas autour de quoi tourner.
  // « Me situer » ramène la carte à la position, même si on l'avait déplacée.
  useEffect(() => {
    if (suivi.actif) setSuivre(true);
  }, [suivi.actif]);
  /** GPS éteint ou appli rouverte : la dernière position connue, mesurée ou touchée, se voit encore sur la carte. */
  const affichee = useMemo((): Releve | null => {
    if (suivi.releve) return suivi.releve;
    if (suivi.touche) return { position: suivi.touche.position, precision: 0, date: suivi.touche.date, recu: suivi.touche.date };
    const p = suivi.marchee.at(-1);
    return p && Date.now() - p.date < POSITION_AFFICHEE_MS ? { position: p.position, precision: p.precision, date: p.date, recu: p.date } : null;
  }, [suivi.releve, suivi.touche, suivi.marchee]);
  const situe = suivi.actif && suivi.releve !== null;
  useEffect(() => {
    if (!situe) setOrientee(false);
  }, [situe]);
  const orienter = (oui: boolean) => {
    if (!oui) return quitterOrientation();
    void autoriserBoussole().then((permis) => {
      if (!permis) return setAvisBoussole('Boussole refusée : autorisez « Mouvements et orientation » pour ce site, puis réessayez.');
      setAvisBoussole('');
      setSuivre(true);
      setOrientee(true);
    }).catch((e) => {
      noter('boussole', e);
      setAvisBoussole('Boussole indisponible sur ce téléphone.');
    });
  };

  const choisirRando = (choisie: Randonnee | null) => {
    // Contrôlée à l'ouverture seulement : ensuite, chaque écriture l'est déjà.
    const r = choisie && choisie.id !== rando?.id ? assainir(choisie) : choisie;
    if (choisie && !r) {
      if (confirm('Le tracé de cette rando est abîmé ou démesuré : elle ne peut pas s’ouvrir. La retirer du téléphone ?')) garder('retirer une rando', db.supprimerRandonnee(choisie.id).then(recharger));
      return;
    }
    setRando(r);
    if (r?.id !== rando?.id) setPose(null);
    if (!r) setTrace(null);
    garder('rando active', db.ecrireValeur('active', r?.id ?? null));
  };

  const changerReglages = (r: Reglages) => {
    setReglages(r);
    garder('réglages', db.ecrireValeur('reglages', r));
  };

  const choisirCalques = (c: ChoixCalques) => {
    setCalques(c);
    setAvisFond(false);
    garder('calques', db.ecrireValeur('calques', c));
  };
  // Retour provisoire : le choix gardé reste celui de l'utilisateur, pour la prochaine ouverture avec réseau.
  const fondEnPanne = useCallback(() => {
    setCalques((c) => ({ ...c, fond: 'plan' }));
    setAvisFond(true);
  }, []);
  const transports = useMemo(() => [...(rando?.gares ?? []), ...(rando?.arrets ?? [])], [rando?.gares, rando?.arrets]);
  const balises = useBalises(rando?.id, rando?.releves?.balises, calques.actifs.sentiers);
  const presents = useMemo(() => {
    const p = new Set<CalqueId>(rando?.lieux?.map((l) => l.categorie));
    if (rando?.pois.length) p.add('refuges');
    if (rando?.commerces?.length) p.add('commerces');
    if (transports.length) p.add('transports');
    if (rando?.sorties?.length || rando?.plansB?.length) p.add('sorties');
    if (rando?.pentes?.passages.length) p.add('pentes');
    if (rando?.difficulte?.passages.length) p.add('delicats');
    if (rando?.zones?.length) p.add('zones');
    if (rando?.reperes?.length) p.add('reperes');
    if (carnet.photos.some((x) => x.position)) p.add('photos');
    if (suivi.marchee.length > 1) p.add('marche');
    return p;
  }, [rando, transports, carnet.photos, suivi.marchee.length]);

  // Les références stables évitent que la carte se recadre à chaque rendu.
  const ligne = useFigee(rando)?.ligne;
  const morceaux = useMemo(
    () => (dessin.actif ? (dessin.base?.morceaux ?? AUCUN_TRACE) : ligne ? [ligne] : (trace?.morceaux ?? comparees?.map((r) => r.ligne) ?? AUCUN_TRACE)),
    [ligne, trace, dessin.actif, dessin.base, comparees],
  );
  const preparer = mode === 'preparer';
  const surProfil = useCallback((d: number | null) => {
    // Sinon, le prochain relevé du GPS ramènerait la carte sur soi ; « Recentrer » le refait.
    if (d !== null) setSuivre(false);
    setCurseur(d === null || !ligne ? null : positionA(ligne, d));
  }, [ligne]);
  useEffect(() => {
    setCurseur(null);
    setMesure(null);
  }, [ligne, mode, dessin.actif]);
  const marchee = useMemo(() => couperTrace(ligne ? relier(suivi.marchee, ligne) : suivi.marchee).map((m) => m.map((p) => p.position)).filter((m) => m.length > 1), [suivi.marchee, ligne]);
  const connus = useMemo(() => [
    ...(rando?.lieux ?? []).map((l) => ({ nom: l.nom, detail: `${l.nature}, km ${(l.d / 1000).toFixed(1).replace('.', ',')}`, position: l.position })),
    ...(rando?.pois ?? []).map((p) => ({ nom: p.nom, detail: `${p.detail}, km ${(p.d / 1000).toFixed(1).replace('.', ',')}`, position: p.position })),
    ...(rando?.sommets ?? []).map((x) => ({ nom: x.nom, detail: 'sommet', position: x.position })),
  ], [rando?.lieux, rando?.pois, rando?.sommets]);
  // En marche, images légères : le réseau y est faible, et la batterie compte.
  const fin = useEnLigne() && mode !== 'marche' && finesseUtile();
  const [reliefFin, setReliefFin] = useState(false);
  const ligneOuverte = rando?.ligne;
  useEffect(() => {
    let abandonne = false;
    setReliefFin(false);
    if (ligneOuverte && calques.actifs.relief && !fin) void reliefFinGarde(ligneOuverte).then((oui) => !abandonne && setReliefFin(oui)).catch(noterDans('relief fin'));
    return () => {
      abandonne = true;
    };
  }, [ligneOuverte, calques.actifs.relief, fin]);
  const mesurer = useCallback((p: Position) => setMesure((m) => m && [...m, p]), []);

  return (
    <div className={reglages.soleil ? 'appli soleil' : 'appli'}>
      <button type="button" className="btn main sauter" onClick={() => document.querySelector<HTMLElement>('.panneau')?.focus()}>Passer la carte</button>
      <header>
        <h1><i className="balise" aria-hidden="true" />Carte rando</h1>
        <nav className="modes">
          <button type="button" aria-pressed={mode === 'preparer'} onClick={() => choisirMode('preparer')}>Préparer</button>
          <button type="button" aria-pressed={mode === 'marche'} aria-disabled={!rando || dessin.actif} onClick={() => (!rando || dessin.actif ? setAvisRando(true) : choisirMode('marche'))}>En rando</button>
        </nav>
      </header>
      {miseAJour && (
        <p className="maj" role="status">
          Nouvelle version prête.
          <button type="button" className="btn" onClick={() => location.reload()}>Recharger</button>
        </p>
      )}
      {avisRando && (
        <p className="maj" role="alert">
          {dessin.actif ? 'Terminez ou quittez d’abord votre tracé.' : trace ? 'Touchez d’abord « Créer ma rando », en bas de cet écran.' : 'Ouvrez d’abord une rando : la vôtre, ou un parcours cherché ou importé.'}
          <button type="button" className="btn" onClick={() => setAvisRando(false)}>OK</button>
        </p>
      )}
      {avisLien && <p className="maj" role="alert">{LIEN_ABIME} <button type="button" className="btn" onClick={() => setAvisLien(false)}>OK</button></p>}
      {muette && <p className="maj" role="alert">Vos randos ne s’ouvrent pas : le téléphone est sans doute plein. Libérez de la place, puis rouvrez l’appli.</p>}
      {panne && <p className="maj" role="alert">Stockage du téléphone inaccessible (plein, ou navigation privée ?) : rien ne sera enregistré.</p>}
      <main className={mode === 'marche' ? 'marche' : undefined}>
        <div className="zone">
          <Barriere partie="la carte">
          <Carte
            fond={fondPour(mode === 'marche' ? FOND_MARCHE : FOND_EN_LIGNE, morceaux[0])}
            choix={calques}
            fin={fin}
            reliefFin={reliefFin}
            surFondEnPanne={fondEnPanne}
            surManque={surManque}
            morceaux={morceaux}
            deuxCouleurs={!dessin.actif && !rando && !trace && comparees !== null}
            pois={rando?.pois ?? AUCUN_POI}
            lieux={rando?.lieux ?? AUCUN_LIEU}
            commerces={rando?.commerces}
            transports={transports}
            sorties={rando?.sorties ?? AUCUNE_SORTIE}
            plansB={rando?.plansB}
            pentes={rando?.pentes}
            delicats={rando?.difficulte?.passages}
            zones={rando?.zones}
            photos={carnet.photos}
            reperes={rando?.reperes ?? AUCUN_REPERE}
            balises={balises}
            muette={dessin.actif || pose !== null || mesure !== null || orientee}
            marchee={marchee}
            rejoindre={suivi.hors && !retour ? suivi.proche : null}
            retour={retour}
            curseur={curseur}
            mesure={mesure ?? AUCUN_POINT}
            ensemble={rando || trace || comparees || dessin.actif ? null : ensemble}
            surOuvrir={(id) => {
              const boucle = ensemble?.find((v) => v.id === id)?.trace;
              if (boucle) setTrace(boucle);
              else choisirRando(randos.find((r) => r.id === id) ?? null);
            }}
            releve={mode === 'marche' ? affichee : suivi.releve}
            enDirect={suivi.actif}
            suivre={suivre || orientee}
            orientee={orientee}
            surNord={quitterOrientation}
            surDeplacement={() => setSuivre(false)}
            surAppui={dessin.actif ? dessin.toucher : pose ? (p) => { setPose(null); pose(p); } : mesure ? mesurer : preparer ? undefined : suivi.situerA}
            dessin={dessin.actif ? dessin.dessin : undefined}
            surPointDeplace={dessin.bouger}
            centre={centre}
          />
          </Barriere>
          <div className="surcarte">
            {rando && !dessin.actif && <button type="button" className="btn" onClick={() => setEn3D(true)}>Vue 3D</button>}
            <Calques choix={calques} surChoix={choisirCalques} presents={presents} balisesGardees={Boolean(rando?.releves?.balises)} />
            {!dessin.actif && !pose && !orientee && <button type="button" className="btn" aria-label="Mesurer sur la carte" title="Mesurer" aria-pressed={mesure !== null} onClick={() => { setRecherche(false); setMesure(mesure ? null : []); }}><Icone nom="mesure" /></button>}
            {!dessin.actif && !pose && !orientee && <button type="button" className="btn" aria-label="Chercher un lieu sur la carte" title="Chercher un lieu" aria-pressed={recherche} onClick={() => { setMesure(null); setRecherche(!recherche); }}><Icone nom="loupe" /></button>}
          </div>
          {recherche && !dessin.actif && !pose && !orientee && (
            <div className="avisfond recherche">
              <ChercherLieu connus={connus} surChoix={(position) => {
                surCentrer(position);
                setRecherche(false);
                setMesure([position]); // un repère, avec l'altitude, la distance et la direction
              }} />
              <button type="button" className="btn" onClick={() => setRecherche(false)}>Fermer</button>
            </div>
          )}
          {mesure && !pose && !orientee && <Mesure points={mesure} ligne={ligne} ici={recente(suivi.releve)?.position ?? suivi.touche?.position ?? null} surPoints={setMesure} />}
          {avisBoussole && <p className="avisfond" role="status">{avisBoussole} <button type="button" className="btn" onClick={() => setAvisBoussole('')}>OK</button></p>}
          {avisFond && <p className="avisfond" role="status">Ce fond ne répond pas : retour au Plan IGN. <button type="button" className="btn" onClick={() => setAvisFond(false)}>OK</button></p>}
          {!avisFond && !avisBoussole && !mesure && manques.length > 0 && <p className="avisfond" role="status">⚠ {manques.includes('pentesIgn') ? 'Pentes IGN incomplètes ici : une zone sans couleur n’est pas forcément douce.' : 'Relief incomplet ici.'}</p>}
        </div>
        <Poignee mode={mode} />
        <div className={`panneau${reglages.texte > 1.2 ? ' tres-grand' : reglages.texte > 1 ? ' grand' : ''}`} tabIndex={-1} role="region" aria-label={mode === 'marche' ? 'Guidage' : 'Préparation'}>
          {mode === 'marche' && rando && (
            // Une erreur ailleurs dans l'écran ne doit emporter ni le suivi du tracé, ni la position à donner aux secours.
            <Barriere partie="le guidage" secours={<Barriere partie="le secours"><Secours rando={rando} suivi={suivi} total={longueur(rando.ligne)} reglages={reglages} /></Barriere>}>
            <Navigation
              rando={rando}
              suivi={suivi}
              reglages={reglages}
              surReglages={changerReglages}
              surModifier={(c) => {
                setRando({ ...rando, ...c });
                garder('modifier la rando', db.modifierRandonnee(rando.id, () => c).then(recharger));
              }}
              suivre={suivre}
              surRecentrer={() => setSuivre(true)}
              orientee={orientee}
              surOrienter={orienter}
              surPoser={surPoser}
              surCentrer={surCentrer}
              surProfil={surProfil}
              surRetour={montrerRetour}
            />
            </Barriere>
          )}
          {/* Masquée plutôt que démontée : un téléchargement en cours reste suivi et annulable. */}
          {dessin.actif && (
            <Barriere partie="le tracé à la main">
            <Dessiner
              etat={dessin}
              reglages={reglages}
              surCentrer={(position) => setCentre({ position })}
              surFini={(t) => {
                choisirRando(null);
                setTrace(t);
                dessin.fermer(true);
              }}
            />
            </Barriere>
          )}
          <div hidden={!preparer || dessin.actif}>
            <Barriere partie="la préparation" secours={<button type="button" className="btn" onClick={() => { demanderSansRando(); location.reload(); }}>Revenir à mes randos</button>}>
            <Preparation
              cachee={!preparer || dessin.actif}
              surDessiner={dessin.commencer}
              surReprendre={() => void dessin.reprendre().then((position) => position && setCentre({ position }))}
              brouillon={brouillon}
              recus={recus}
              surRecusLus={surRecusLus}
              surComparer={setComparees}
              trace={trace}
              rando={rando}
              randos={randos}
              reglages={reglages}
              surReglages={changerReglages}
              surTrace={setTrace}
              surRando={choisirRando}
              surChangement={recharger}
              surRestaure={async () => {
                setReglages(await db.lireReglages());
                setCalques(lireChoix(await db.lireValeur('calques')));
                setBrouillon(Boolean((await db.lireValeur<Brouillon | null>('dessin'))?.dessin?.points?.length));
                await recharger();
              }}
              surSupprimer={async (id) => {
                await db.mettreALaCorbeille(id);
                choisirRando(null);
                await recharger();
              }}
              surPartir={() => {
                choisirMode('marche');
                // Le bouton touché se cache : le clavier et le lecteur d'écran passent au guidage.
                document.querySelector<HTMLElement>('.panneau')?.focus({ preventScroll: true });
              }}
              surPoser={surPoser}
              surCentrer={surCentrer}
              surProfil={surProfil}
              ensemble={ensemble}
              surEnsemble={setEnsemble}
            />
            </Barriere>
          </div>
          {rando && !dessin.actif && <Barriere key={rando.id} partie="le carnet"><CarnetRando rando={rando} carnet={carnet} suivi={suivi} reglages={reglages} surReglages={changerReglages} /></Barriere>}
        </div>
      </main>
      {en3D && rando && (
        <Suspense fallback={<div className="vue3d"><p className="etat3d" role="status">Chargement…</p></div>}>
          <Barriere partie="la vue 3D" secours={<button type="button" className="btn" onClick={() => setEn3D(false)}>Fermer</button>}>
            <Vue3D rando={rando} leger={mode === 'marche'} position={suivi.releve?.position ?? null} surFermer={() => setEn3D(false)} />
          </Barriere>
        </Suspense>
      )}
    </div>
  );
}
