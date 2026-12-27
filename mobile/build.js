// Bundles the phone engine into android/engine/. Run: npm run build:mobile
import { build } from 'esbuild';
import { copyFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { phoneBuild } from './options.js';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
mkdirSync(here('../android/engine'), { recursive: true });
await build({ ...phoneBuild, entryPoints: [here('engine.js')], outfile: here('../android/engine/engine.js'), minify: true, format: 'iife' });
copyFileSync(here('worker.html'), here('../android/engine/worker.html'));
console.log('Built android/engine/engine.js');
