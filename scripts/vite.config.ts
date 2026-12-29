// Construit le script du catalogue pour Node, avec le code même de l'appli.
import { defineConfig } from 'vite';

export default defineConfig({ publicDir: false, build: { ssr: 'scripts/catalogue.ts', outDir: 'node_modules/.catalogue', target: 'node22', emptyOutDir: true } });
