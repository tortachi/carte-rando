// Sauvegarde et restauration de toutes les données de l'appli, par fichier.
import { useEffect, useState } from 'react';
import { aujourdHui } from '../lib/dates';
import { ecrireValeur, lireValeur } from '../lib/db';
import { telechargerFichier } from '../lib/gpx';
import { restaurer, sauvegarder } from '../lib/sauvegarde';

const casse = (abimes: string[]) => (abimes.length ? ` ⚠ Abîmé : ${abimes.join(' ; ')}.` : '');
/** Discret tant que c'est récent. */
const etatDate = (quand: number | null | undefined) => {
  if (quand === undefined) return '';
  const jours = quand === null ? null : Math.floor((Date.now() - quand) / 86_400_000);
  return jours === null ? ' · jamais faite' : jours >= 30 ? ` · il y a ${jours} jours` : '';
};
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;

export default function Sauvegarde({ vide, surRestaure }: { vide: boolean; surRestaure: () => Promise<void> }) {
  const [etat, setEtat] = useState('');
  const [occupe, setOccupe] = useState(false);
  const [derniere, setDerniere] = useState<number | null>();

  useEffect(() => {
    void lireValeur<number>('sauvegarde').then((d) => setDerniere(d ?? null)).catch(() => {});
  }, []);

  async function faire(attente: string, action: () => Promise<string>, echec: (e: unknown) => string) {
    setOccupe(true);
    setEtat(attente);
    try {
      setEtat(await action());
    } catch (e) {
      setEtat(echec(e));
    }
    setOccupe(false);
  }

  const creer = () =>
    faire('Préparation de la sauvegarde…', async () => {
      const { fichier, randos, photos, abimes } = await sauvegarder();
      telechargerFichier(`carte-rando-${aujourdHui()}.sauvegarde`, fichier);
      const maintenant = Date.now();
      await ecrireValeur('sauvegarde', maintenant);
      setDerniere(maintenant);
      return `✓ Fichier créé et relu : ${pluriel(randos, 'rando')}, ${pluriel(photos, 'photo')}, ${Math.max(0.1, fichier.size / 1e6).toFixed(1).replace('.', ',')} Mo. Rangez-le ailleurs que sur ce téléphone.${casse(abimes)}`;
    }, () => 'Sauvegarde impossible.');

  const relire = (fichier: File) =>
    faire('Restauration…', async () => {
      try {
        const { randos, traces, photos, abimes } = await restaurer(fichier);
        return (randos || photos || traces
          ? `Ajouté : ${pluriel(randos, 'rando')} et ${pluriel(photos, 'photo')}.${traces ? ` Trace marchée complétée pour ${pluriel(traces, 'rando')}.` : ''}${randos ? ' Retéléchargez les cartes avant de partir.' : ''}`
          : 'Rien à ajouter : tout était déjà sur ce téléphone.') + casse(abimes);
      } finally {
        await surRestaure();
      }
    // Chrome répond aussi « DataError » ou « UnknownError » quand il n'y a plus de place.
    }, (e) => (e instanceof DOMException && !/^Not(Readable|Found)Error$/.test(e.name)
      ? 'Téléphone plein : libérez de la place puis recommencez, ce qui est déjà restauré est gardé.'
      : 'Restauration interrompue : fichier abîmé, incomplet, ou qui n’est pas une sauvegarde.'));

  return (
    <details className="fiche">
      <summary>💾 Sauvegarde{!vide && etatDate(derniere)}</summary>
      <p>Randos, sac, traces marchées, photos et réglages dans un seul fichier, pour changer de téléphone ou ne rien perdre. Les cartes n’y sont pas.</p>
      <div className="ligne">
        {!vide && <button type="button" className="btn main" disabled={occupe} onClick={() => void creer()}>Tout sauvegarder</button>}
        <label className="btn">
          Restaurer
          <input type="file" className="masque" disabled={occupe} onChange={(e) => {
            const fichier = e.target.files?.[0];
            e.target.value = '';
            if (fichier) void relire(fichier);
          }} />
        </label>
      </div>
      {etat && <p role="status">{etat}</p>}
      <p className="note">
        {derniere ? `Dernière sauvegarde le ${new Date(derniere).toLocaleDateString('fr-FR')}. ` : ''}
        Restaurer ajoute ce qui manque et ne remplace rien. Le fichier contient vos positions et vos photos : ne le partagez pas.
      </p>
    </details>
  );
}
