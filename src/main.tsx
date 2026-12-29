// Point d'entrée : affiche l'appli et installe le service worker.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import Barriere from './components/Barriere';
import './styles.css';

createRoot(document.getElementById('racine')!).render(
  <StrictMode>
    <Barriere>
      <App />
    </Barriere>
  </StrictMode>,
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('./sw.js');
