// Point d'entrée : affiche l'appli et installe le service worker.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import Barriere from './components/Barriere';
import { noterDans, surveillerErreurs } from './lib/erreurs';
import './styles.css';

surveillerErreurs();

createRoot(document.getElementById('racine')!).render(
  <StrictMode>
    <Barriere>
      <App />
    </Barriere>
  </StrictMode>,
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(noterDans('installation hors ligne'));
