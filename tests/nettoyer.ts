// Avant chaque fichier de test : tout écran affiché est fermé à la fin de son test.
// Laissé ouvert, il peut se redessiner une fois la page de test détruite, et faire échouer l'ensemble au hasard.
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(cleanup);
