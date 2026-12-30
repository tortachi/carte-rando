// Carnet : photos et résumé des journées marchées, gardés sur le téléphone.
import Icone from './Icone';
import { useEffect, useState } from 'react';
import type { Carnet } from '../hooks/useCarnet';
import type { Suivi } from '../hooks/useSuivi';
import { journees, pageCarnet, pages, resumer, type Journee } from '../lib/carnet';
import { formaterJour } from '../lib/dates';
import { lireJournal } from '../lib/db';
import { noter, noterDans } from '../lib/erreurs';
import { nomFichier, telechargerFichier } from '../lib/gpx';
import { enAdresse } from '../lib/image';
import { formaterHeure } from '../lib/temps';
import type { Randonnee } from '../types';

export default function CarnetRando({ rando, carnet, suivi }: { rando: Randonnee; carnet: Carnet; suivi: Suivi }) {
  const [ouvert, setOuvert] = useState(false);
  const [jours, setJours] = useState<Journee[]>([]);
  const [etat, setEtat] = useState('');
  const { photos } = carnet;
  const troncon = Math.floor(suivi.d / 500);

  useEffect(() => {
    if (!ouvert) return;
    let abandonne = false;
    void lireJournal(rando.id).then((p) => !abandonne && setJours(journees(p, rando.profil))).catch(noterDans('trace marchée'));
    return () => {
      abandonne = true;
    };
  }, [ouvert, rando.id, rando.profil, troncon]);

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
      {etat && <p role="status">{etat}</p>}
      {liste.length === 0 && <p className="note">Vos photos se placent sur le parcours d’après leur position, ou leur heure et votre trace.</p>}
      {liste.map((p) => (
        <section key={p.date}>
          <h4>{formaterJour(p.date)}</h4>
          {p.journee && <p>{resumer(p.journee)}</p>}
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
      <p className="note">Copies réduites, sur ce téléphone seulement : gardez vos originaux et exportez le carnet.</p>
    </details>
  );
}
