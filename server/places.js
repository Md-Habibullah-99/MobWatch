import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

export const places = JSON.parse(readFileSync(new URL('./places.json', import.meta.url), 'utf8'));
export const cityList = () => createRequire(import.meta.url)('all-the-cities');
