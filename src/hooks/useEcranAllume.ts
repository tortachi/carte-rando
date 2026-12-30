// Garde l'écran allumé : écran éteint, une page web ne reçoit plus le GPS et ses téléchargements s'arrêtent.
import { useEffect } from 'react';

/** Le système peut reprendre l'écran (batterie faible) sans prévenir la page : on vérifie régulièrement. */
const RONDE_MS = 30_000;

export function useEcranAllume(actif: boolean): void {
  useEffect(() => {
    if (!actif) return;
    let verrou: WakeLockSentinel | undefined;
    let fini = false;
    let demande = false;
    const rendre = (v: WakeLockSentinel | undefined) => void v?.release().catch(() => {});
    const prendre = () => {
      if (document.hidden || demande || (verrou && !verrou.released) || !navigator.wakeLock) return;
      demande = true;
      navigator.wakeLock.request('screen').then((v) => {
        // Accordé après l'arrêt : le rendre, sinon l'écran resterait allumé.
        if (fini) rendre(v);
        else verrou = v;
      }).catch(() => {}).finally(() => {
        demande = false;
      });
    };
    prendre();
    document.addEventListener('visibilitychange', prendre);
    const ronde = setInterval(prendre, RONDE_MS);
    return () => {
      fini = true;
      clearInterval(ronde);
      document.removeEventListener('visibilitychange', prendre);
      rendre(verrou);
    };
  }, [actif]);
}
