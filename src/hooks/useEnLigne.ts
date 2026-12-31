// Vrai tant que le téléphone annonce du réseau.
import { useSyncExternalStore } from 'react';

const suivre = (changer: () => void) => {
  window.addEventListener('online', changer);
  window.addEventListener('offline', changer);
  return () => {
    window.removeEventListener('online', changer);
    window.removeEventListener('offline', changer);
  };
};

export const useEnLigne = (): boolean => useSyncExternalStore(suivre, () => navigator.onLine);
