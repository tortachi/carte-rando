import { useCallback, useEffect, useMemo, useState } from 'react';
import Carte from './components/Map';
import Navigation from './components/Navigation';
import Preparation from './components/Preparation';
import { useMiseAJour } from './hooks/useMiseAJour';
import { useSuivi } from './hooks/useSuivi';
import * as db from './lib/db';
import { FOND_EN_LIGNE, FOND_MARCHE } from './lib/fonds';
import { REGLAGES_PAR_DEFAUT, type PoiSurTrace, type Position, type Randonnee, type Reglages, type Trace } from './types';

type Mode = 'preparer' | 'marche';
const AUCUN_POI: PoiSurTrace[] = [];
const AUCUN_TRACE: Position[][] = [];

export default function App() {
  const [mode, setMode] = useState<Mode>('preparer');
  const [trace, setTrace] = useState<Trace | null>(null);
  const [rando, setRando] = useState<Randonnee | null>(null);
  const [randos, setRandos] = useState<Randonnee[]>([]);
  const [reglages, setReglages] = useState<Reglages>(REGLAGES_PAR_DEFAUT);
  const [suivre, setSuivre] = useState(true);
  const [panne, setPanne] = useState(false);
  const suivi = useSuivi(rando, reglages);
  const miseAJour = useMiseAJour();

  const recharger = useCallback(async () => setRandos(await db.listerRandonnees()), []);

  // Au lancement, on reprend là où l'on en était, même sans réseau.
  useEffect(() => {
    void (async () => {
      await recharger();
      setReglages(await db.lireReglages());
      const id = await db.lireValeur<string>('active');
      const active = id ? await db.lireRandonnee(id) : undefined;
      if (!active) return;
      setRando(active);
      if ((await db.lireValeur<Mode>('mode')) === 'marche') setMode('marche');
    })().catch(() => setPanne(true));
  }, [recharger]);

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

  // Les références stables évitent que la carte se recadre à chaque rendu.
  const morceaux = useMemo(() => (rando ? [rando.ligne] : (trace?.morceaux ?? AUCUN_TRACE)), [rando?.id, trace]);

  return (
    <div className="appli">
      <header>
        <h1>Carte rando</h1>
        <nav className="modes">
          <button type="button" aria-pressed={mode === 'preparer'} onClick={() => choisirMode('preparer')}>Préparer</button>
          <button type="button" aria-pressed={mode === 'marche'} disabled={!rando} onClick={() => choisirMode('marche')}>En rando</button>
        </nav>
      </header>
      {miseAJour && (
        <p className="maj" role="status">
          Nouvelle version prête.
          <button type="button" className="btn" onClick={() => location.reload()}>Recharger</button>
        </p>
      )}
      {panne && <p className="maj" role="alert">Stockage du téléphone inaccessible (navigation privée ?) : rien ne sera enregistré.</p>}
      <main>
        <div className="zone">
          <Carte
            fond={mode === 'marche' ? FOND_MARCHE : FOND_EN_LIGNE}
            morceaux={morceaux}
            pois={rando?.pois ?? AUCUN_POI}
            releve={suivi.releve}
            suivre={suivre}
            surDeplacement={() => setSuivre(false)}
            surAppui={mode === 'marche' ? suivi.situerA : undefined}
          />
        </div>
        <div className="panneau">
          {mode === 'marche' && rando && (
            <Navigation
              rando={rando}
              suivi={suivi}
              reglages={reglages}
              surReglages={changerReglages}
              suivre={suivre}
              surRecentrer={() => setSuivre(true)}
            />
          )}
          {/* Masquée plutôt que démontée : un téléchargement en cours reste suivi et annulable. */}
          <div hidden={mode === 'marche'}>
            <Preparation
              trace={trace}
              rando={rando}
              randos={randos}
              reglages={reglages}
              surReglages={changerReglages}
              surTrace={setTrace}
              surRando={choisirRando}
              surChangement={recharger}
              surSupprimer={async (id) => {
                await db.supprimerRandonnee(id);
                choisirRando(null);
                await recharger();
              }}
              surPartir={() => choisirMode('marche')}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
