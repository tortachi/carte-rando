// Écran principal : bascule entre « Préparer » et « En rando », carte commune aux deux.
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Calques from './components/Calques';
import Carte from './components/Map';
import CarnetRando from './components/CarnetRando';
import Dessiner from './components/Dessiner';
import Navigation from './components/Navigation';
import Preparation from './components/Preparation';
import { useCarnet } from './hooks/useCarnet';
import { useDessin, type Brouillon } from './hooks/useDessin';
import { useMiseAJour } from './hooks/useMiseAJour';
import { useSuivi } from './hooks/useSuivi';
import { CALQUES_PAR_DEFAUT, lireChoix, type CalqueId, type ChoixCalques } from './lib/calques';
import * as db from './lib/db';
import { viderReserve } from './lib/reserve';
import { verifierCartes } from './lib/cartes';
import { FOND_EN_LIGNE, FOND_MARCHE, fondPour } from './lib/fonds';
import { REGLAGES_PAR_DEFAUT, type Lieu, type PoiSurTrace, type Position, type Randonnee, type Reglages, type Sortie, type Trace } from './types';

type Mode = 'preparer' | 'marche';
const AUCUN_POI: PoiSurTrace[] = [];
const AUCUN_LIEU: Lieu[] = [];
const AUCUNE_SORTIE: Sortie[] = [];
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
  const [avisFond, setAvisFond] = useState(false);
  const [suivre, setSuivre] = useState(true);
  const [en3D, setEn3D] = useState(false);
  const [panne, setPanne] = useState(false);
  const suivi = useSuivi(rando, reglages);
  const carnet = useCarnet(rando);
  const miseAJour = useMiseAJour();
  const dessin = useDessin();
  const [centre, setCentre] = useState<{ position: Position } | null>(null);

  const recharger = useCallback(async () => setRandos(await db.listerRandonnees()), []);

  // Un tracé commencé, fermé avant la fin, se reprend plus tard.
  const [brouillon, setBrouillon] = useState(false);
  useEffect(() => {
    if (!dessin.actif) void db.lireValeur<Brouillon | null>('dessin').then((b) => setBrouillon(Boolean(b?.dessin?.points?.length)), () => {});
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
      void viderReserve(); // laissée par un téléchargement coupé net
      setReglages(await db.lireReglages());
      setCalques(lireChoix(await db.lireValeur('calques')));
      const id = await db.lireValeur<string>('active');
      const active = id ? await db.lireRandonnee(id) : undefined;
      if (!active) return;
      setRando(active);
      if ((await db.lireValeur<Mode>('mode')) === 'marche') setMode('marche');
    })().catch(() => {
      clearTimeout(attente);
      setPanne(true);
    });
    return () => clearTimeout(attente);
  }, [recharger]);

  // Un peu après l'ouverture, pour ne pas ralentir l'affichage.
  useEffect(() => {
    if (!rando?.cartes) return;
    const attente = setTimeout(() => {
      void verifierCartes(rando).then((r) => {
        if (!r) return;
        setRando((actuelle) => (actuelle?.id === r.id ? { ...actuelle, cartes: false } : actuelle));
        void recharger();
      }).catch(() => {});
    }, 1000);
    return () => clearTimeout(attente);
  }, [rando?.id, rando?.cartes, mode]);

  const choisirMode = (m: Mode) => {
    if (m === 'preparer') suivi.arreter();
    setSuivre(true);
    setMode(m);
    void db.ecrireValeur('mode', m);
  };

  const choisirRando = (r: Randonnee | null) => {
    setRando(r);
    if (!r) setTrace(null);
    void db.ecrireValeur('active', r?.id ?? null);
  };

  const changerReglages = (r: Reglages) => {
    setReglages(r);
    void db.ecrireValeur('reglages', r);
  };

  const choisirCalques = (c: ChoixCalques) => {
    setCalques(c);
    setAvisFond(false);
    void db.ecrireValeur('calques', c).catch(() => {});
  };
  // Retour provisoire : le choix gardé reste celui de l'utilisateur, pour la prochaine ouverture avec réseau.
  const fondEnPanne = useCallback(() => {
    setCalques((c) => ({ ...c, fond: 'plan' }));
    setAvisFond(true);
  }, []);
  const transports = useMemo(() => [...(rando?.gares ?? []), ...(rando?.arrets ?? [])], [rando?.gares, rando?.arrets]);
  const presents = useMemo(() => {
    const p = new Set<CalqueId>(rando?.lieux?.map((l) => l.categorie));
    if (rando?.pois.length) p.add('refuges');
    if (rando?.commerces?.length) p.add('commerces');
    if (transports.length) p.add('transports');
    if (rando?.sorties?.length) p.add('sorties');
    if (rando?.pentes?.passages.length) p.add('pentes');
    if (rando?.zones?.length) p.add('zones');
    if (carnet.photos.some((x) => x.position)) p.add('photos');
    return p;
  }, [rando, transports, carnet.photos]);

  // Les références stables évitent que la carte se recadre à chaque rendu.
  const morceaux = useMemo(
    () => (dessin.actif ? (dessin.base?.morceaux ?? AUCUN_TRACE) : rando ? [rando.ligne] : (trace?.morceaux ?? comparees?.map((r) => r.ligne) ?? AUCUN_TRACE)),
    [rando?.id, trace, dessin.actif, dessin.base, comparees],
  );
  const preparer = mode === 'preparer';

  return (
    <div className="appli">
      <header>
        <h1>Carte rando</h1>
        <nav className="modes">
          <button type="button" aria-pressed={mode === 'preparer'} onClick={() => choisirMode('preparer')}>Préparer</button>
          <button type="button" aria-pressed={mode === 'marche'} disabled={!rando || dessin.actif} onClick={() => choisirMode('marche')}>En rando</button>
        </nav>
      </header>
      {miseAJour && (
        <p className="maj" role="status">
          Nouvelle version prête.
          <button type="button" className="btn" onClick={() => location.reload()}>Recharger</button>
        </p>
      )}
      {muette && <p className="maj" role="alert">Vos randos ne s’ouvrent pas : le téléphone est sans doute plein. Libérez de la place, puis rouvrez l’appli.</p>}
      {panne && <p className="maj" role="alert">Stockage du téléphone inaccessible (plein, ou navigation privée ?) : rien ne sera enregistré.</p>}
      <main className={mode === 'marche' ? 'marche' : undefined}>
        <div className="zone">
          <Carte
            fond={fondPour(mode === 'marche' ? FOND_MARCHE : FOND_EN_LIGNE, morceaux[0])}
            choix={calques}
            surFondEnPanne={fondEnPanne}
            morceaux={morceaux}
            deuxCouleurs={!dessin.actif && !rando && !trace && comparees !== null}
            pois={rando?.pois ?? AUCUN_POI}
            lieux={rando?.lieux ?? AUCUN_LIEU}
            commerces={rando?.commerces}
            transports={transports}
            sorties={rando?.sorties ?? AUCUNE_SORTIE}
            pentes={rando?.pentes}
            zones={rando?.zones}
            photos={carnet.photos}
            releve={suivi.releve}
            suivre={suivre}
            surDeplacement={() => setSuivre(false)}
            surAppui={dessin.actif ? dessin.toucher : preparer ? undefined : suivi.situerA}
            dessin={dessin.actif ? dessin.dessin : undefined}
            surPointDeplace={dessin.bouger}
            centre={centre}
          />
          <div className="surcarte">
            {rando && !dessin.actif && <button type="button" className="btn" onClick={() => setEn3D(true)}>Vue 3D</button>}
            <Calques choix={calques} surChoix={choisirCalques} presents={presents} />
          </div>
          {avisFond && <p className="avisfond" role="status">Ce fond ne répond pas : retour au Plan IGN. <button type="button" className="btn" onClick={() => setAvisFond(false)}>OK</button></p>}
        </div>
        <div className="panneau">
          {mode === 'marche' && rando && (
            <Navigation
              rando={rando}
              suivi={suivi}
              reglages={reglages}
              surReglages={changerReglages}
              surModifier={(c) => {
                setRando({ ...rando, ...c });
                void db.modifierRandonnee(rando.id, () => c).then(recharger).catch(() => setPanne(true));
              }}
              suivre={suivre}
              surRecentrer={() => setSuivre(true)}
            />
          )}
          {/* Masquée plutôt que démontée : un téléchargement en cours reste suivi et annulable. */}
          {dessin.actif && (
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
          )}
          <div hidden={!preparer || dessin.actif}>
            <Preparation
              surDessiner={dessin.commencer}
              surReprendre={() => void dessin.reprendre().then((position) => position && setCentre({ position }))}
              brouillon={brouillon}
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
                await db.supprimerRandonnee(id);
                choisirRando(null);
                await recharger();
              }}
              surPartir={() => choisirMode('marche')}
            />
          </div>
          {rando && !dessin.actif && <CarnetRando key={rando.id} rando={rando} carnet={carnet} suivi={suivi} />}
        </div>
      </main>
      {en3D && rando && (
        <Suspense fallback={<div className="vue3d"><p className="etat3d" role="status">Chargement…</p></div>}>
          <Vue3D rando={rando} position={suivi.releve?.position ?? null} surFermer={() => setEn3D(false)} />
        </Suspense>
      )}
    </div>
  );
}
