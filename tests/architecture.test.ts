// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const fichiers = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => /\.(tsx?|js|css)$/.test(f));
const lire = (f: string) => readFileSync(join('src', f), 'utf8');

it('src/lib ne dépend ni de React, ni des hooks, ni des composants', () => {
  const fautifs = fichiers.filter((f) => f.startsWith('lib') && /from '(react|react-dom[^']*|[./]+\/(hooks|components)\/[^']*)'/.test(lire(f)));
  expect(fautifs).toEqual([]);
});
it('chaque fichier commence par un commentaire', () => {
  expect(fichiers.filter((f) => !/^\/[/*]/.test(lire(f)))).toEqual([]);
});
