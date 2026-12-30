// Garde l'écran allumé : écran éteint, une page web ne reçoit plus le GPS et ses téléchargements s'arrêtent.
import { useEffect } from 'react';

export function useEcranAllume(actif: boolean): void {
  useEffect(() => {
    if (!actif) return;
    let verrou: WakeLockSentinel | undefined;
    let fini = false;
    const prendre = () => {
      if (document.hidden) return;
      void navigator.wakeLock?.request('screen').then((v) => {
        // Accordé après l'arrêt : le rendre, sinon l'écran resterait allumé.
        if (fini) return v.release();
        verrou = v;
      }).catch(() => {});
    };
    prendre();
    document.addEventListener('visibilitychange', prendre);
    return () => {
      fini = true;
      document.removeEventListener('visibilitychange', prendre);
      void verrou?.release();
    };
  }, [actif]);
}
