// Règles qui attrapent de vraies pannes : promesses oubliées, hooks mal utilisés. Le style n'est pas contrôlé.
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/', 'node_modules/', 'coverage/', 'playwright-report/', 'test-results/'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.recommended],
    plugins: { 'react-hooks': reactHooks },
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'react-hooks/rules-of-hooks': 'error',
      // Les dépendances laissées de côté l'ont été exprès (calculs lourds) ; « npm run lint » en plafonne le nombre.
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  // « act » rend une fausse promesse quand l'action est synchrone.
  { files: ['tests/**'], rules: { '@typescript-eslint/no-floating-promises': 'off' } },
);
