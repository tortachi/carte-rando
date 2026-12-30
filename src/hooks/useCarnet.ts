// Photos d'une rando, avec leurs adresses d'affichage.
import { noter, noterDans } from '../lib/erreurs';
import { useCallback, useEffect, useRef, useState } from 'react';
import { positionALHeure } from '../lib/carnet';
import { enregistrerPhoto, lireJournal, listerPhotos, supprimerPhoto, type Photo } from '../lib/db';
import { lireExif } from '../lib/exif';
import { projeter } from '../lib/geo';
import type { Releve } from '../lib/gps';
import { reduire } from '../lib/image';
import type { Randonnee } from '../types';

export interface PhotoAffichee extends Photo {
  adresse: string;
}

export interface Carnet {
  photos: PhotoAffichee[];
  /** Renvoie le nombre de fichiers illisibles. */
  ajouter: (fichiers: File[], releve: Releve | null) => Promise<number>;
  legender: (id: string, legende: string) => Promise<void>;
  supprimer: (id: string) => Promise<void>;
}

const RECENT_MS = 300_000;

export function useCarnet(rando: Randonnee | null): Carnet {
  const [photos, setPhotos] = useState<PhotoAffichee[]>([]);
  const adresses = useRef(new Map<string, string>());
  const id = rando?.id;

  const recharger = useCallback(async (pour: string, valable: () => boolean) => {
    const liste = await listerPhotos(pour);
    if (!valable()) return;
    const a = adresses.current;
    for (const [k, url] of a) {
      if (liste.some((p) => p.id === k)) continue;
      URL.revokeObjectURL(url);
      a.delete(k);
    }
    setPhotos(liste.map((p) => {
      if (!a.has(p.id)) a.set(p.id, URL.createObjectURL(p.image));
      return { ...p, adresse: a.get(p.id)! };
    }));
  }, []);

  const courant = useRef(id);
  courant.current = id;
  const relire = useCallback(async () => {
    if (id) await recharger(id, () => courant.current === id);
  }, [id, recharger]);

  useEffect(() => {
    setPhotos([]);
    void relire().catch(noterDans('photos'));
    const a = adresses.current;
    return () => {
      for (const url of a.values()) URL.revokeObjectURL(url);
      a.clear();
    };
  }, [relire]);

  const ajouter = async (fichiers: File[], releve: Releve | null) => {
    if (!rando) return 0;
    const journal = await lireJournal(rando.id);
    let illisibles = 0;
    for (const [i, f] of fichiers.entries()) {
      let image: Blob;
      try {
        image = await reduire(f);
      } catch (e) {
        noter('photo illisible', e);
        illisibles++;
        continue;
      }
      // Les informations de prise de vue sont au début du fichier.
      const exif = lireExif(await f.slice(0, 262_144).arrayBuffer());
      const date = exif.date ?? (f.lastModified || Date.now());
      const recente = releve && Math.abs(date - releve.recu) < RECENT_MS ? releve.position : undefined;
      const position = exif.position ?? positionALHeure(journal, date) ?? recente;
      const surTrace = position && projeter(rando.ligne, position);
      await enregistrerPhoto({
        id: `${Date.now().toString(36)}-${i}`, rando: rando.id, date, legende: '', image,
        ...(position ? { position } : {}),
        ...(surTrace && surTrace.ecart < 1000 ? { d: surTrace.d } : {}),
      });
    }
    await relire();
    return illisibles;
  };

  const legender = async (photo: string, legende: string) => {
    const p = photos.find((x) => x.id === photo);
    if (!p || p.legende === legende) return;
    const { adresse: _adresse, ...garder } = p;
    await enregistrerPhoto({ ...garder, legende });
    await relire();
  };

  const supprimer = async (photo: string) => {
    await supprimerPhoto(photo);
    await relire();
  };

  return { photos, ajouter, legender, supprimer };
}
