// Carnet : photos et résumé des journées marchées, gardés sur le téléphone.
import Icone from './Icone';
import { useEffect, useMemo, useState } from 'react';
import type { Carnet } from '../hooks/useCarnet';
import type { Suivi } from '../hooks/useSuivi';
import { adapterReglages, comparerJour, direEcart } from '../lib/allure';
import { journees, pageCarnet, pages, resumer } from '../lib/carnet';
import { formaterJour } from '../lib/dates';
import { lireJournal, type PointJournal } from '../lib/db';
import { noter, noterDans } from '../lib/erreurs';
import { relier } from '../lib/relier';
import { nomFichier, telechargerFichier } from '../lib/gpx';
import { enAdresse } from '../lib/image';
import { formaterHeure } from '../lib/temps';
import type { Randonnee, Reglages } from '../types';

export default function CarnetRando({ rando, carnet, suivi, reglages, surReglages }: { rando: Randonnee; carnet: Carnet; suivi: Suivi; reglages: Reglages; surReglages: (r: Reglages) => void }) {
  const [ouvert, setOuvert] = useState(false);
  const [points, setPoints] = useState<PointJournal[]>([]);
  const [etat, setEtat] = useState('');
  const { photos } = carnet;
  const troncon = Math.floor(suivi.d / 500);

  useEffect(() => {
    if (!ouvert) return;
    let abandonne = false;
    void lireJournal(rando.id).then((p) => !abandonne && setPoints(p)).catch(noterDans('trace marchée'));
    return () => {
      abandonne = true;
    };
  }, [ouvert, rando.id, troncon]);
  const jours = useMemo(() => journees(relier(points, rando.ligne), rando.profil), [points, rando.ligne, rando.profil]);
  const ecarts = useMemo(() => new Map(jours.map((j) => [j.date, comparerJour(points.filter((p) => p.date >= j.debut && p.date <= j.fin), rando.profil, reglages)])), [jours, points, rando.profil, reglages]);
  // Toutes les journées ensemble : une seule, par mauvais temps ou avec des enfants, ne dit pas l'allure habituelle.
  const [reel, prevu] = [...ecarts.values()].reduce(([r, p], e) => [r + (e?.reel ?? 0), p + (e?.prevu ?? 0)], [0, 0]);
  const facteur = prevu > 0 ? reel / prevu : 1;

  async function essayer(attente: string, echec: string, action: () => Promise<string>) {
    setEtat(attente);
    try {
      setEtat(await action());
    } catch (e) {
      noter('carnet', e);
      setEtat(echec);
    }
  }

  const ajouter = (fichiers: File[]) =>
    essayer('Ajout des photos…', 'Photo non enregistrée : le téléphone manque peut-être de place.', async () => {
      const illisibles = await carnet.ajouter(fichiers, suivi.releve);
      return illisibles ? `${illisibles} fichier(s) dans un format illisible ici.` : '';
    });

  const exporter = () =>
    essayer('Préparation de la page…', 'Export impossible.', async () => {
      const images = await Promise.all(photos.map(async ({ image, ...p }) => ({ ...p, adresse: await enAdresse(image) })));
      telechargerFichier(`${nomFichier(rando.nom)}-carnet.html`, pageCarnet(rando, jours, images), 'text/html');
      return '';
    });

  const champ = (libelle: string, direct: boolean) => (
    <label className="btn">
      {libelle}
      <input type="file" accept="image/*" className="masque" {...(direct ? { capture: 'environment' as const } : { multiple: true })} onChange={(e) => {
        const fichiers = [...(e.target.files ?? [])];
        e.target.value = '';
        if (fichiers.length) void ajouter(fichiers);
      }} />
    </label>
  );
  const liste = pages(jours, photos);

  return (
    <details className="fiche carnet" onToggle={(e) => setOuvert(e.currentTarget.open)}>
      <summary><Icone nom="photo" /><span>Mon carnet{photos.length > 0 && ` (${photos.length} photo${photos.length > 1 ? 's' : ''})`}</span></summary>
      <div className="ligne">
        {champ('Prendre une photo', true)}
        {champ('Ajouter des photos', false)}
        {liste.length > 0 && <button type="button" className="btn" onClick={() => void exporter()}>Exporter le carnet</button>}
      </div>
      <p role="status">{etat}</p>
      {liste.length === 0 && <p className="note">Vos photos se placent sur le parcours d’après leur position, ou celle de « Me situer » au même moment.</p>}
      {liste.map((p) => (
        <section key={p.date}>
          <h4>{formaterJour(p.date)}</h4>
          {p.journee && <p>{resumer(p.journee)}</p>}
          {ecarts.get(p.date) && <p>{direEcart(ecarts.get(p.date)!)}</p>}
          {p.photos.map((f) => (
            <figure key={f.id}>
              <img src={f.adresse} alt={f.legende || 'Photo de la rando'} loading="lazy" />
              <figcaption>
                {formaterHeure(new Date(f.date))} · {f.d !== undefined ? `km ${(f.d / 1000).toFixed(1).replace('.', ',')}` : f.position ? 'loin du parcours' : 'position inconnue'}
              </figcaption>
              <div className="ligne">
                <input type="text" defaultValue={f.legende} maxLength={200} placeholder="Légende" aria-label="Légende de la photo"
                  onBlur={(e) => void carnet.legender(f.id, e.target.value.trim()).catch((erreur) => {
                    noter('légende', erreur);
                    setEtat('Légende non enregistrée.');
                  })} />
                <button type="button" className="btn" onClick={() => confirm('Supprimer cette photo du carnet ?') && void carnet.supprimer(f.id).catch((e) => {
                  noter('photo', e);
                  setEtat('Photo non supprimée. Réessayez.');
                })}>Supprimer</button>
              </div>
            </figure>
          ))}
        </section>
      ))}
      {Math.abs(facteur - 1) >= 0.1 && (
        <div className="alerte">
          Sur cette rando, hors pauses, vous avez marché {Math.round(Math.abs(facteur - 1) * 100)} % plus {facteur > 1 ? 'lentement' : 'vite'} que vos réglages.{' '}
          <button type="button" className="btn" onClick={() => surReglages(adapterReglages(reglages, facteur))}>Adapter mes temps</button>
        </div>
      )}
      <p className="note">Copies réduites, sur ce téléphone seulement : gardez vos originaux et exportez le carnet.</p>
    </details>
  );
}
