// Prévient quand une nouvelle version a remplacé celle qui est affichée.
import { useEffect, useState } from 'react';

export function useMiseAJour(): boolean {
  const [prete, setPrete] = useState(false);
  useEffect(() => {
    const sw = navigator.serviceWorker;
    if (!sw) return;
    // Sans service worker au chargement, c'est la première installation : rien à annoncer.
    let installee = Boolean(sw.controller);
    const change = () => {
      if (installee) setPrete(true);
      installee = true;
    };
    // Une appli installée reste longtemps en mémoire : on revérifie quand elle revient à l'écran.
    const verifier = () => {
      if (!document.hidden) void sw.getRegistration().then((r) => r?.update()).catch(() => {});
    };
    sw.addEventListener('controllerchange', change);
    document.addEventListener('visibilitychange', verifier);
    return () => {
      sw.removeEventListener('controllerchange', change);
      document.removeEventListener('visibilitychange', verifier);
    };
  }, []);
  return prete;
}
