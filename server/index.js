import { config } from './config.js';
import { openDb } from './db.js';
import { Store } from './store.js';
import { Gdelt } from './gdelt.js';
import { NewsApi, Rss } from './feeds.js';
import { createApp } from './app.js';

const log = (m) => console.log(new Date().toISOString().slice(0, 19).replace('T', ' '), m);
const store = new Store(openDb(config.dbPath));
const sources = [];
if (config.gdelt.enabled) sources.push(new Gdelt(store, config.gdelt, log));
for (const f of config.rssFeeds) sources.push(new Rss(store, f, log));
if (config.newsApiKey) sources.push(new NewsApi(store, config.newsApiKey, config.newsApiMinutes));

const status = { updating: false, lastUpdate: null, sources: sources.map((s) => ({ name: s.name, ok: null, at: null, error: null })) };

async function update() {
  if (status.updating) return;
  status.updating = true;
  await Promise.all(sources.map(async (s, n) => {
    try {
      const r = await s.run();
      if (r) { Object.assign(status.sources[n], { ok: true, at: Date.now(), error: null }); log(`${s.name}: ${r.new} new, ${r.merged} merged`); }
    } catch (e) {
      Object.assign(status.sources[n], { ok: false, at: Date.now(), error: e.message });
      log(`${s.name} failed: ${e.message}`);
    }
  }));
  const joined = store.consolidate();
  if (joined) log(`joined ${joined} duplicate incidents`);
  store.prune(config.retentionDays);
  if (status.sources.some((s) => s.ok)) status.lastUpdate = Date.now();
  status.updating = false;
}

const app = createApp({ store, status, webDir: config.root + 'web', retentionDays: config.retentionDays });
app.listen(config.port, () => {
  log(`MobWatch is running at http://localhost:${config.port}`);
  update();
  setInterval(update, config.pollMinutes * 60e3);
});
