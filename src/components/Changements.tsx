// « Ce qui a changé » depuis le dernier contrôle : météo, alertes et rivières, jusqu'à ce qu'on l'ait vu.
import { useEffect, useMemo, useState } from 'react';
import type { EtatBulletins } from '../hooks/useBulletins';
import { avisAlertes } from '../lib/avisDuJour';
import { comparer, photographier, type Photographie } from '../lib/changements';
import { aujourdHui, formaterInstant } from '../lib/dates';
import { ecrireValeur, lireValeur } from '../lib/db';
import { noterDans } from '../lib/erreurs';
import type { Etape } from '../lib/etapes';
import type { Randonnee } from '../types';

export default function Changements({ rando, etapes, alertes }: { rando: Randonnee; etapes: Etape[]; alertes?: Pick<EtatBulletins, 'bulletins' | 'territoires'> }) {
  const [gardee, setGardee] = useState<Photographie | null | undefined>();
  const cle = `controle:${rando.id}`;
  useEffect(() => {
    let abandonne = false;
    setGardee(undefined);
    void lireValeur<Photographie>(cle).then((p) => !abandonne && setGardee(p ?? null)).catch(noterDans('dernier contrôle'));
    return () => {
      abandonne = true;
    };
  }, [cle]);
  const { bulletins, territoires } = alertes ?? {};
  const photo = useMemo(() => {
    const dernier = etapes.at(-1)!.date;
    // Avant la première lecture des alertes, « pas de carte valable » ne serait pas une nouvelle.
    const avis = bulletins && territoires ? avisAlertes(rando, dernier, { bulletins, territoires }, Date.now()) : [];
    return photographier(rando, etapes, avis, aujourdHui());
  }, [rando, etapes, bulletins, territoires]);

  const garder = (p: Photographie) => {
    setGardee(p);
    void ecrireValeur(cle, p).catch(noterDans('dernier contrôle'));
  };
  // Premier contrôle, ou sujet jamais vu : noté sans rien dire.
  useEffect(() => {
    if (gardee === undefined) return;
    const neufs = Object.entries(photo.sujets).filter(([k]) => !gardee?.sujets[k]);
    if (!neufs.length) return;
    garder(gardee ? { le: gardee.le, sujets: { ...gardee.sujets, ...Object.fromEntries(neufs) } } : photo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gardee, photo]);

  const changements = gardee ? comparer(gardee, photo) : [];
  if (!changements.length) return null;
  return (
    <section className="alerte changements" aria-label="Ce qui a changé">
      <strong>Changé depuis le {formaterInstant(gardee!.le)}</strong>
      <ul className="liste">
        {changements.map((c) => <li key={c.nom}><strong>{c.nom}</strong> : {c.apres}<small>avant : {c.avant}</small></li>)}
      </ul>
      <button type="button" className="btn" onClick={() => garder(photo)}>C’est vu</button>
    </section>
  );
}
