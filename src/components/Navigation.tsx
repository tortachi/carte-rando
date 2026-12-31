// En rando, sans réseau : alerte hors tracé, temps restant, position.
import { useEffect, useMemo, useState } from 'react';
import type { Suivi } from '../hooks/useSuivi';
import { useRivieres } from '../hooks/useRivieres';
import { useMeteoFraiche } from '../hooks/useMeteoFraiche';
import { useAnnonces } from '../hooks/useAnnonces';
import { adapterReglages, allureReelle, type Allure } from '../lib/allure';
import { ajouterJours, aujourdHui, formaterInstant } from '../lib/dates';
import { lireJournal } from '../lib/db';
import { POSITION_VIEILLE_MS, texteSuivi } from '../lib/etat';
import { ecrireLitres, faitChaud, litres, LONG_SEC_H, MAX_LITRES, tronconSec } from '../lib/eau';
import { estCamping, estGarde, etapesDe, nuitsPrevues } from '../lib/etapes';
import { longueur } from '../lib/geo';
import { altitudeDouteuse } from '../lib/gps';
import { couperTrace, ecrireGpx, nomFichier, telechargerFichier } from '../lib/gpx';
import { delicatsDevant, nomDelicat, serieux, TYPES_DELICAT } from '../lib/difficulte';
import { ETATS_RESERVATION, euros, faite } from '../lib/reservations';
import { boussolePossible } from '../lib/boussole';
import { SIGNES } from '../lib/ravitaillement';
import { nomRepere, reperesDevant, TYPES_REPERE, versGpx } from '../lib/reperes';
import { encoreLa } from '../lib/signalements';
import { CATEGORIES, pointsEau } from '../lib/lieux';
import { meteoEtape, meteoNuit, peuSure, vieille } from '../lib/meteo';
import { montees, monteeSuivante } from '../lib/montee';
import { altitudeA, arriveeSansJour, avecDetour, direDetour, formaterDistance, formaterDuree, formaterHeure, PART_PAUSES, tempsRestant } from '../lib/temps';
import type { PoiSurTrace, Position, Randonnee, Reglages } from '../types';
import { noter, noterDans } from '../lib/erreurs';
import { dire, taire, voixDisponible } from '../lib/voix';
import Barriere from './Barriere';
import Changements from './Changements';
import { allerA } from './Partie';
import PlansB from './PlansB';
import ChangerPlan from './ChangerPlan';
import { DelicatsDevant } from './Difficulte';
import FicheRefuge from './FicheRefuge';
import HeureParHeure from './HeureParHeure';
import { GueDevant } from './NiveauRivieres';
import LigneMeteo, { LigneNuit } from './LigneMeteo';
import ModePoche from './ModePoche';
import Panorama from './Panorama';
import Profil from './Profil';
import { LigneCommerce } from './Ravitaillement';
import { RappelProche } from './Prevenir';
import Reperes, { type Poser } from './Reperes';
import Secours from './Secours';
import Sources from './Sources';
import DemiTour from './DemiTour';
import AlluresTypes from './AlluresTypes';
import TailleTexte from './TailleTexte';
import VersLeTrace from './VersLeTrace';

interface Props {
  rando: Randonnee;
  suivi: Suivi;
  reglages: Reglages;
  surReglages: (r: Reglages) => void;
  surModifier: (c: Partial<Randonnee>) => void;
  suivre: boolean;
  surRecentrer: () => void;
  /** Carte tournée dans le sens où l'on regarde ; absent sans position GPS. */
  orientee?: boolean;
  surOrienter?: (oui: boolean) => void;
  surPoser: Poser;
  surCentrer: (p: Position) => void;
  /** Point touché sur le profil, en mètres depuis le départ ; null : plus rien. */
  surProfil?: ((d: number | null) => void) | undefined;
}

interface But {
  titre: string;
  nom: string;
  d: number;
  poi: PoiSurTrace | undefined;
}

const SUR_PLACE_M = 300;
/** À partir de cette heure, on ne repart plus d'un endroit où l'on doit dormir. */
const SOIR_H = 16;

/** Ouvre les secours, et y place le clavier ou le lecteur d'écran. */
const versSecours = () => {
  allerA('nav-secours');
  document.querySelector<HTMLElement>('#nav-secours summary, #nav-secours button')?.focus({ preventScroll: true });
};
const aller = (ou: string) => document.getElementById(`nav-${ou}`)?.scrollIntoView({ block: 'start' });

export default function Navigation({ rando, suivi, reglages, surReglages, surModifier, suivre, surRecentrer, orientee = false, surOrienter, surPoser, surCentrer, surProfil }: Props) {
  // Les heures d'arrivée avancent même sans nouveau relevé.
  const [, setTic] = useState(0);
  const [poche, setPoche] = useState(false);
  useEffect(() => {
    const minuterie = setInterval(() => setTic((n) => n + 1), 20_000);
    return () => clearInterval(minuterie);
  }, []);

  const total = useMemo(() => longueur(rando.ligne), [rando.ligne]);
  useAnnonces(rando, total, suivi, reglages);
  const { etat: lectureMeteo, lire: lireMeteo } = useMeteoFraiche(rando, surModifier);
  useRivieres(rando, surModifier);
  const devant = rando.pois.filter((p) => p.d > suivi.d + 50 && p.d < total - 50);
  const refuge = devant.find((p) => p.type === 'refuge' && !estCamping(p));
  const jour = aujourdHui();
  // À l'étape du jour, ou en repos : la nuit de ce soir est ici, pas au refuge suivant.
  // Sans date de départ, le soir, près d'une nuit prévue : c'est là que l'on dort, pas à la suivante.
  const nuitIci = rando.depart || new Date().getHours() < SOIR_H ? -1 : nuitsPrevues(rando, total).findIndex((p) => Math.abs(p.d - suivi.d) <= SUR_PLACE_M);
  const depart = rando.depart ?? (nuitIci >= 0 ? ajouterJours(jour, -nuitIci) : undefined);
  const etapes = useMemo(() => (depart ? etapesDe({ ...rando, depart }, reglages) : []), [rando, depart, reglages]);
  const duJour = etapes.findIndex((e) => e.date === jour);
  const surPlace = duJour >= 0 && etapes[duJour]!.id !== 'arrivee' && Math.abs(etapes[duJour]!.a - suivi.d) <= SUR_PLACE_M ? etapes[duJour]! : undefined;
  const soir = devant.find((p) => rando.nuits.includes(p.id));
  const eaux = useMemo(() => pointsEau(rando.pois, rando.lieux), [rando.pois, rando.lieux]);
  const commerces = encoreLa(rando.commerces, rando.signalements);
  const courses = commerces.find((c) => c.type !== 'repas' && c.d > suivi.d + 50);
  const repas = commerces.find((c) => c.type === 'repas' && c.d > suivi.d + 50);
  const mien = reperesDevant(rando, suivi.d)[0];
  const eau = eaux.find((p) => p.d > suivi.d + 50);
  const suivante = eau && eaux.find((p) => p.d > eau.d + 50);
  // Sur place ou presque : c'est ce qui suit qui dit combien remplir.
  const sec = tronconSec(rando.profil, rando.commerces, eau?.d ?? suivi.d, suivante?.d ?? total, reglages);
  // Mieux vaut le savoir un kilomètre avant qu'une fois la source passée.
  const derniereEau = Boolean(eau && rando.lieux && eau.d - suivi.d <= 1500 && sec.heures >= LONG_SEC_H);
  const chaleur = faitChaud(rando.meteo, [jour]);
  const aPorter = litres(sec.heures, chaleur);
  const aVoir = (rando.lieux ?? []).filter((l) => l.categorie !== 'eau' && l.d > suivi.d - 100 && l.d < suivi.d + 3000).slice(0, 4);
  const cotes = useMemo(() => montees(rando.profil), [rando.profil]);
  const montee = monteeSuivante(cotes, rando.profil, suivi.d, reglages);
  const buts = [
    refuge && { titre: 'Prochain refuge', nom: refuge.nom, d: refuge.d, poi: refuge },
    soir && soir !== refuge && { titre: surPlace ? 'Prochaine nuit' : 'Ce soir', nom: soir.nom, d: soir.d, poi: soir },
    { titre: 'Fin de la rando', nom: 'Arrivée', d: total, poi: undefined },
  ].filter((b): b is But => Boolean(b));

  // Météo de ce qui reste à marcher aujourd'hui, puis de l'étape de demain.
  const demain = ajouterJours(jour, 1);
  const prochaine = etapes[duJour + 1];
  const apres = devant.filter((p) => rando.nuits.includes(p.id))[1];
  const meteo = surPlace
    ? [
        { titre: 'Aujourd’hui', prevision: meteoEtape(rando.meteo, jour, surPlace.a, surPlace.a) },
        { titre: 'Demain', prevision: prochaine ? prochaine.prevision : null },
      ]
    : [
        { titre: 'Aujourd’hui', prevision: meteoEtape(rando.meteo, jour, suivi.d, soir?.d ?? total) },
        ...(soir ? [{ titre: 'Demain', prevision: rando.nuits.filter((n) => n === soir.id).length > 1 ? meteoEtape(rando.meteo, demain, soir.d, soir.d) : meteoEtape(rando.meteo, demain, soir.d, apres?.d ?? total) }] : []),
      ];

  const orage = meteo[0]!.prevision?.jour.orage;
  const nuit = soir && !estGarde(soir) ? meteoNuit(rando.meteo, jour, soir.d, altitudeA(rando.profil, soir.d)) : null;
  const age = rando.meteo && vieille(rando.meteo);

  const prochain = soir ?? refuge;
  // Le relevé ne se compare à la carte que sur le tracé : à côté, le terrain est plus haut ou plus bas.
  const altitude = altitudeA(rando.profil, suivi.d);
  const fauxGps = suivi.releve !== null && (suivi.ecart ?? Infinity) <= 40 && altitudeDouteuse(suivi.releve, altitude);
  const enPoche = avecDetour(tempsRestant(rando.profil, suivi.d, prochain?.d ?? total, reglages), prochain?.ecart, reglages);

  const bandeau = !suivi.actif && !suivi.message ? 'GPS arrêté. Touchez la carte pour vous situer.' : texteSuivi(suivi);

  // Allure du jour, relue tous les 500 m : le journal grossit vite.
  const [allure, setAllure] = useState<Allure | null>(null);
  const troncon = Math.floor(suivi.d / 500);
  useEffect(() => {
    let abandonne = false;
    void lireJournal(rando.id)
      .then((points) => {
        const duJour = points.filter((p) => aujourdHui(new Date(p.date)) === jour);
        if (!abandonne) setAllure(allureReelle(duJour, rando.profil, reglages));
      })
      .catch(noterDans('allure du jour'));
    return () => {
      abandonne = true;
    };
  }, [rando.id, rando.profil, troncon, reglages, jour]);
  const ecartAllure = allure ? Math.round((allure.facteur - 1) * 100) : 0;

  const [exportation, setExportation] = useState('');
  async function exporter() {
    try {
      const morceaux = couperTrace(await lireJournal(rando.id)).filter((m) => m.length > 1);
      if (!morceaux.length) return setExportation('Aucune trace enregistrée pour cette rando.');
      setExportation('');
      telechargerFichier(`${nomFichier(rando.nom)}-marche.gpx`, ecrireGpx(`${rando.nom} (marché)`, morceaux.map((m) => m.map((p) => p.position)), morceaux.map((m) => m.map((p) => p.date)), versGpx(rando.reperes)));
    } catch (e) {
      noter('export de la trace', e);
      setExportation('Export impossible.');
    }
  }

  const nombre = (cle: 'vitesseKmh' | 'monteeMh' | 'seuilM', libelle: string, min: number, max: number, pas: number) => (
    <label>
      {libelle}
      <input key={reglages[cle]} type="number" min={min} max={max} step={pas} defaultValue={reglages[cle]}
        onBlur={(e) => {
          const v = Number(e.target.value);
          if (v >= min && v <= max) surReglages({ ...reglages, [cle]: v });
          else e.target.value = String(reglages[cle]);
        }} />
    </label>
  );

  const boutonMeteo = (
    <>
      <button type="button" className="btn" disabled={lectureMeteo === 'lecture'} onClick={() => void lireMeteo()}>{lectureMeteo === 'lecture' ? 'Lecture de la météo…' : 'Relire la météo'}</button>
      {lectureMeteo === 'echec' && <p className="note" role="status">Météo non lue : réseau absent ou service occupé. {rando.meteo ? 'L’ancienne prévision reste affichée.' : ''}</p>}
    </>
  );

  /** Au refuge, on cherche ce qu'on avait convenu. */
  const direReserve = (id: string) => {
    const r = rando.nuits.includes(id) && rando.reservations?.find((x) => x.nuit === id);
    if (!r || r.etat === 'inutile') return '';
    return [`${faite(r) ? '✓' : '⚠'} ${ETATS_RESERVATION[r.etat]}`, r.prix !== undefined && r.etat !== 'paye' && euros(r.prix), r.note].filter(Boolean).join(' · ');
  };
  const voirBut = (b: But, principal = false) => {
      const t = avecDetour(tempsRestant(rando.profil, suivi.d, b.d, reglages), b.poi?.ecart, reglages);
      const arrivee = new Date(Date.now() + t.heures * (1 + PART_PAUSES) * 3_600_000);
      const longue = t.heures > 12;
      const tard = longue ? null : arriveeSansJour(rando.ligne[0]!, arrivee);
      return (
        <section key={b.titre} className={`but${tard ? ' tard' : ''}${principal ? ' principal' : ''}`} aria-label={b.titre}>
          <small>{b.titre}</small>
          <strong>{b.nom}</strong>
          <p className="temps">{formaterDuree(t.heures)} <span>{longue ? 'sur plusieurs jours' : `arrivée vers ${formaterHeure(arrivee)}`}</span></p>
          <p>{formaterDistance(t.metres)}{t.reliefConnu ? ` · + ${t.plus} m · − ${t.moins} m` : ' · relief inconnu'}{direDetour(b.poi?.ecart) && ` · ${direDetour(b.poi?.ecart)}`}</p>
          {tard && <p>⚠ Arrivée {tard}.</p>}
          {b.poi && direReserve(b.poi.id) && <p>{direReserve(b.poi.id)}</p>}
          {b.poi && <FicheRefuge poi={b.poi} />}
        </section>
      );
  };

  // Le but du soir d'abord ; déjà sur place, c'est « Ce soir ici » qui le remplace.
  const premier = surPlace ? undefined : buts.find((b) => b.d === prochain?.d) ?? buts.at(-1);
  const delicat = delicatsDevant(rando.difficulte, suivi.d, 3000).find(serieux);
  const heureIci = new Date().getHours();
  const rafales = meteo[0]!.prevision?.jour.rafales ?? 0;
  const reperes: { ou: string; texte: string; danger?: boolean }[] = [
    ...(orage && heureIci < orage.a ? [{ ou: 'meteo', texte: `⛈️ ${orage.de} h – ${orage.a} h`, danger: true }] : []),
    ...(rafales >= 60 ? [{ ou: 'meteo', texte: `💨 ${Math.round(rafales)} km/h`, danger: true }] : []),
    ...(!rando.meteo ? [{ ou: 'meteo', texte: '⚠ Pas de météo', danger: true }] : age ? [{ ou: 'meteo', texte: `⚠ Météo d’il y a ${age}`, danger: true }] : []),
    ...(delicat ? [{ ou: 'delicats', texte: `${TYPES_DELICAT[delicat.type].signe} ${delicat.de > suivi.d ? formaterDistance(delicat.de - suivi.d) : nomDelicat(delicat).split(',')[0]!}`, danger: true }] : []),
    ...(eau ? [{ ou: 'eau', danger: derniereEau, texte: `💧 ${derniereEau ? 'Dernière eau : ' : ''}${formaterDistance(eau.d - suivi.d)}` }] : rando.lieux && total - suivi.d > 1000 ? [{ ou: 'eau', texte: '💧 Aucune connue', danger: true }] : []),
    ...(mien && mien.d - suivi.d < 5000 ? [{ ou: 'reperes', texte: `${TYPES_REPERE[mien.type].signe} ${formaterDistance(mien.d - suivi.d)}`, danger: mien.type === 'danger' }] : []),
    ...(montee ? [{ ou: 'montee', texte: `⛰️ + ${montee.plus} m` }] : []),
  ].slice(0, 6);

  return (
    <div className="volet">
      <div className="tete">
        <p className={`bandeau${suivi.hors ? ' hors' : bandeau.startsWith('Sur le tracé') ? ' bon' : ''}`} role={suivi.hors ? 'alert' : 'status'}>{bandeau}</p>
        <button type="button" className="btn urgence" aria-label="SOS : secours et repli" onClick={versSecours}>SOS</button>
      </div>
      {suivi.actif && suivi.hors && suivi.cap !== null && suivi.releve && Date.now() - suivi.releve.recu < POSITION_VIEILLE_MS && <VersLeTrace cap={suivi.cap} />}
      {suivi.repris && (
        <p className="alerte" role="status">
          L’appli s’était fermée : le GPS a repris tout seul. Un appui est nécessaire pour le son et la vibration.{' '}
          <button type="button" className="btn" onClick={suivi.activerAlertes}>Réactiver les alertes</button>
        </p>
      )}
      {suivi.tracePerdue && <p className="alerte" role="status">⚠ Le téléphone est plein : votre trace marchée ne s’enregistre plus. Le guidage continue. Libérez de la place.</p>}
      {!suivi.actif && <button type="button" className="btn main large" onClick={suivi.demarrer}>Démarrer le GPS</button>}
      {surPlace && (
        <section className="but" aria-label="Ce soir ici">
          <small>{surPlace.repos ? 'Jour de repos' : 'Étape du jour terminée'}</small>
          <strong>{surPlace.nom}</strong>
          <p>Vous dormez ici ce soir.</p>
          {direReserve(surPlace.id) && <p>{direReserve(surPlace.id)}</p>}
        </section>
      )}
      {premier && voirBut(premier, true)}
      <div className="reperes">
        {reperes.map((r) => <button key={r.texte} type="button" className={r.danger ? 'repere-nav danger' : 'repere-nav'} onClick={() => aller(r.ou)}>{r.texte}</button>)}
      </div>
      <div id="nav-secours"><Barriere partie="le secours"><Secours rando={rando} suivi={suivi} total={total} reglages={reglages} /></Barriere></div>
      <div className="ligne">
        {suivi.actif && !suivre && <button type="button" className="btn" onClick={surRecentrer}>Recentrer</button>}
        {suivi.actif && suivi.releve && surOrienter && boussolePossible() && <button type="button" className="btn" aria-pressed={orientee} onClick={() => surOrienter(!orientee)}>{orientee ? 'Remettre le nord en haut' : 'Tourner la carte avec moi'}</button>}
        <button type="button" className="btn" onClick={() => { if (!suivi.actif) suivi.demarrer(); setPoche(true); }}>Mode poche</button>
        <button type="button" className="btn" aria-pressed={reglages.soleil} onClick={() => surReglages({ ...reglages, soleil: !reglages.soleil })}>☀ Plein soleil</button>
        {voixDisponible() && (
          <button type="button" className="btn" aria-pressed={reglages.voix} onClick={() => {
            surReglages({ ...reglages, voix: !reglages.voix });
            // Dit tout de suite : on entend la voix et le volume avant de ranger le téléphone.
            if (reglages.voix) taire();
            else dire('Annonces vocales activées.', true);
          }}>{reglages.voix ? '🔊 Voix activée' : '🔇 Activer la voix'}</button>
        )}
      </div>
      <DemiTour rando={rando} d={suivi.d} reglages={reglages} />
      {fauxGps && <p className="alerte" role="status">⚠ Altitude GPS douteuse : {Math.round(suivi.releve!.altitude!)} m, la carte dit {Math.round(altitude!)} m sur le tracé. Fiez-vous à la carte, et vérifiez votre position avec ce que vous voyez.</p>}
      {!rando.cartes && <p className="alerte">⚠ Cartes hors ligne incomplètes : sans réseau, la carte aura des trous. Téléchargez-les dans « Préparer ».</p>}
      {poche && <ModePoche suivi={suivi} but={{ nom: prochain?.nom ?? 'Arrivée', ...enPoche }} surSortir={() => setPoche(false)} />}

      {allure && Math.abs(ecartAllure) >= 15 && (
        <div className="alerte" role="status">
          Aujourd’hui, hors pauses, vous marchez {Math.abs(ecartAllure)} % plus {ecartAllure > 0 ? 'lentement' : 'vite'} que prévu.{' '}
          <button type="button" className="btn" onClick={() => surReglages(adapterReglages(reglages, allure.facteur))}>Adapter mes temps</button>
        </div>
      )}

      {buts.filter((b) => b !== premier).map((b) => voirBut(b))}
      <DelicatsDevant donnees={rando.difficulte} d={suivi.d} />
      <GueDevant rivieres={rando.rivieres} difficulte={rando.difficulte} d={suivi.d} />
      {montee && (
        <section id="nav-montee" className="but" aria-label="Montée">
          <small>{montee.dans > 0 ? `Prochaine montée, dans ${formaterDistance(montee.dans)}` : 'Montée en cours : il reste'} ({montee.numero} sur {montee.nombre})</small>
          <strong>+ {montee.plus} m · {formaterDuree(montee.heures)}</strong>
          <p>{formaterDistance(montee.metres)} à {montee.pente} % en moyenne, jusqu’à {Math.round(montee.sommet)} m</p>
          {montee.dans === 0 && <progress max={1} value={montee.faite} aria-label="Part de la montée déjà gravie" />}
        </section>
      )}
      {etapes.length > 0 && <Changements rando={rando} etapes={etapes} />}
      {rando.meteo ? (
        <section id="nav-meteo" className="but" aria-label="Météo">
          {age && <p className="alerte">⚠ Prévision vieille de {age} : ne comptez plus dessus, relisez-la dès que vous avez du réseau.</p>}
          {orage && new Date().getHours() < orage.a && (
            <p className="alerte">⛈️ Orage possible entre {orage.de} h et {orage.a} h : avant, soyez redescendu des sommets et des crêtes, loin des arbres isolés.</p>
          )}
          {meteo.map((m) => (
            <div key={m.titre}>
              <small>{m.titre}</small>
              {m.prevision ? <LigneMeteo prevision={m.prevision} incertaine={peuSure(rando.meteo!, m.prevision.jour.date)} /> : <p className="note">Pas de prévision enregistrée.</p>}
              {m.titre !== 'Demain' && !surPlace && <HeureParHeure rando={rando} reglages={reglages} date={jour} de={Math.floor(suivi.d / 200) * 200} a={soir?.d ?? total} depart={heureIci + Math.floor(new Date().getMinutes() / 10) / 6} />}
              {m.titre !== 'Demain' && nuit && <LigneNuit nuit={nuit} />}
            </div>
          ))}
          <p className="note">Prévision du {formaterInstant(rando.meteo.releveLe)} · Open-Meteo.com</p>
          {boutonMeteo}
        </section>
      ) : (
        <div id="nav-meteo">
          <p className="alerte">⚠ Aucune météo enregistrée : relisez-la dès que vous avez du réseau.</p>
          {boutonMeteo}
        </div>
      )}
      <div id="nav-eau">
        {eau && (
          <>
            <p>💧 {eau.nom} dans {formaterDistance(eau.d - suivi.d)}{eau.ecart > 50 && `, à ${Math.round(eau.ecart)} m du chemin`}{' '}({eau.potable ? 'dite potable, débit non garanti' : 'potabilité et débit non garantis'}).<small className="note"> {eau.source}</small></p>
            {eau.poi && <FicheRefuge poi={eau.poi} />}
          </>
        )}
        {rando.lieux && sec.a - sec.de > 1000 && (
          <p className={sec.heures >= 3 ? 'alerte' : 'note'}>
            {eau ? 'Ensuite, pas' : '💧 Pas'} d’eau connue {suivante ? 'pendant' : 'd’ici l’arrivée :'} {formaterDistance(sec.a - sec.de)}, {formaterDuree(sec.heures)} de marche.{' '}
            {aPorter > MAX_LITRES ? 'Trop pour tout porter : prévoyez où en reprendre' : `Comptez ${ecrireLitres(aPorter)}${chaleur ? ', il fait chaud' : ', le double s’il fait chaud'}`}.{sec.village && ' Commerces en route : demandez-y de l’eau.'}
          </p>
        )}
      </div>
      {courses && (
        <details className="fiche">
          <summary>{SIGNES[courses.type]} {courses.nom} dans {formaterDistance(courses.d - suivi.d)}</summary>
          <ul className="liste"><li><LigneCommerce c={courses} signalements={rando.signalements} surSignalements={(signalements) => surModifier({ signalements })} /></li></ul>
        </details>
      )}
      {repas && (
        <details className="fiche">
          <summary>{SIGNES.repas} {repas.nom} dans {formaterDistance(repas.d - suivi.d)}</summary>
          <ul className="liste"><li><LigneCommerce c={repas} signalements={rando.signalements} surSignalements={(signalements) => surModifier({ signalements })} /></li></ul>
        </details>
      )}
      {aVoir.length > 0 && (
        <section className="but" aria-label="À voir bientôt">
          <small>À voir dans les 3 km</small>
          {aVoir.map((l) => (
            <p key={l.id}>{CATEGORIES[l.categorie].signe} {l.nom}{l.remarquable && ' ⭐'} : {l.d - suivi.d > 100 ? `dans ${formaterDistance(l.d - suivi.d)}` : 'ici'}{l.ecart > 50 && `, à ${Math.round(l.ecart)} m du tracé`}</p>
          ))}
        </section>
      )}
      <RappelProche rando={rando} surModifier={surModifier} />
      <details id="nav-reperes" className="fiche">
        <summary>📍 Mes repères{mien ? ` : ${nomRepere(mien)} dans ${formaterDistance(mien.d - suivi.d)}` : rando.reperes?.length ? ` (${rando.reperes.length})` : ''}</summary>
        <Reperes key={rando.id} rando={rando} surModifier={surModifier} surPoser={surPoser} surCentrer={surCentrer} releve={suivi.releve} d={suivi.d} />
      </details>
      <Barriere partie="le panorama"><Panorama rando={rando} position={suivi.releve?.position ?? suivi.touche?.position ?? null} d={suivi.d} /></Barriere>
      {duJour >= 0 && <PlansB rando={rando} etapes={[etapes[duJour]!]} reglages={reglages} />}
      <ChangerPlan rando={rando} reglages={reglages} d={suivi.d} surModifier={surModifier} />
      <Profil profil={rando.profil} position={suivi.d} surPoint={surProfil} />
      <p className="note">Parcouru : {formaterDistance(suivi.d)} sur {formaterDistance(total)}.{altitude !== null && ` Altitude ici d’après la carte : ${Math.round(altitude)} m.`} Durées sans les pauses, heures d’arrivée avec 15 min de pause par heure. L’écran doit rester allumé.</p>
      {/* En bas : arrêté par mégarde, le suivi ne prévient plus de rien. */}
      {suivi.actif && <button type="button" className="btn" onClick={suivi.arreter}>Arrêter le GPS</button>}

      <Sources rando={rando} />
      <details>
        <summary>Réglages</summary>
        <div className="reglages">
          <AlluresTypes reglages={reglages} surReglages={surReglages} />
          <TailleTexte reglages={reglages} surReglages={surReglages} />
          {nombre('vitesseKmh', 'Vitesse à plat (km/h)', 1, 8, 0.1)}
          {nombre('monteeMh', 'Montée (m par heure)', 100, 1500, 10)}
          {nombre('seuilM', 'Alerte hors tracé (m)', 10, 500, 5)}
          <label className="coche"><input type="checkbox" checked={reglages.son} onChange={(e) => surReglages({ ...reglages, son: e.target.checked })} />Son</label>
          <label className="coche"><input type="checkbox" checked={reglages.vibration} onChange={(e) => surReglages({ ...reglages, vibration: e.target.checked })} />Vibration (pas sur iPhone)</label>
          <button type="button" className="btn" onClick={() => void exporter()}>Exporter ma trace réelle</button>
          {exportation && <p role="status">{exportation}</p>}
          <button type="button" className="btn" onClick={() => confirm('Effacer l’avancement et la trace réelle de cette rando ?') && void suivi.recommencer().catch((e) => {
            noter('recommencer', e);
            setExportation('Effacement impossible. Réessayez.');
          })}>Recommencer cette rando</button>
        </div>
      </details>
    </div>
  );
}
