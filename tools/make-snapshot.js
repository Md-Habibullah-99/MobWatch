// Saves the last 3 days from the local database as the sample news packed into the Android app.
// Run it after the server has loaded news: node tools/make-snapshot.js
import { writeFileSync } from 'node:fs';
import { config } from '../server/config.js';
import { openDb } from '../server/db.js';
import { Store } from '../server/store.js';

const store = new Store(openDb(config.dbPath));
const incidents = store.list({ since: Date.now() - 72 * 3600e3 }).map((i) => ({ ...i, articles: store.get(i.id).articles.slice(0, 5) }));
if (!incidents.length) throw new Error('The database has no news yet. Start the server first.');
writeFileSync(config.root + 'android/snapshot.json', JSON.stringify({ generatedAt: Date.now(), incidents }));
console.log(`Saved ${incidents.length} incidents`);
