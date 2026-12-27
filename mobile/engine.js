// Runs inside the Android app when no server is set: loads GDELT's small event files
// (about 35 KB for each 15 minutes) and builds the map on the phone.
import './polyfills.js';
import { parseEvents } from './events.js';
import { PhoneStore } from './store.js';

const STEP = 15 * 60e3, HOUR = 3600e3;
const KEEP_DAYS = 30, MAX_BACKFILL_HOURS = 72;
const toStamp = (ms) => new Date(ms).toISOString().replace(/[-:T]/g, '').slice(0, 14);
const fromStamp = (s) => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10), +s.slice(10, 12));

const open = () => new Promise((ok, no) => {
  const r = indexedDB.open('mobwatch', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('state');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
const request = async (mode, fn) => {
  const db = await open();
  try {
    return await new Promise((ok, no) => {
      const tx = db.transaction('state', mode), r = fn(tx.objectStore('state'));
      tx.oncomplete = () => ok(r.result);
      tx.onerror = tx.onabort = () => no(tx.error);
    });
  } finally { db.close(); }
};

let store, rev = null, running = null, runningHours = 0, listener = () => {};
const status = { updating: false, lastUpdate: null, progress: null, error: null };

/** Load the saved news, again if the background check saved newer news in the meantime. */
async function ready() {
  if (store && status.updating) return;
  try {
    const savedRev = await request('readonly', (s) => s.get('rev'));
    if (store && savedRev === rev) return;
    const saved = await request('readonly', (s) => s.get('news'));
    if (store && status.updating) return;
    store = new PhoneStore(saved);
    rev = savedRev;
    status.lastUpdate = saved?.lastUpdate || null;
  } catch (e) {
    console.warn('saved news not readable', e);
    store = store || new PhoneStore(null);
  }
}
async function save() {
  const next = `${Date.now()}-${Math.random()}`;
  try {
    await request('readwrite', (s) => { s.put({ ...store.toJSON(), lastUpdate: status.lastUpdate }, 'news'); return s.put(next, 'rev'); });
    rev = next;
  } catch (e) { console.warn('could not save news', e); } // storage full: the news stays usable until the app closes
}
/** The app and the background check must not update at the same time. */
const locked = (fn) => (navigator.locks ? navigator.locks.request('mobwatch-update', fn) : fn());

async function text(name) {
  const r = await fetch(`gdelt/${name}`, { cache: 'no-store' });
  if (r.status === 404) return null; // GDELT skips a window now and then
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

async function run(hours, onProgress) {
  const jobs = [];
  for (const [list, suffix] of [['lastupdate.txt', ''], ['lastupdate-translation.txt', '.translation']]) {
    const m = ((await text(list)) || '').match(/(\d{14})\.(?:translation\.)?export/);
    if (!m) throw new Error('unexpected reply');
    const last = fromStamp(m[1]);
    for (let t = last; t > last - Math.min(hours, MAX_BACKFILL_HOURS) * HOUR; t -= STEP) {
      const name = toStamp(t) + suffix;
      if (!store.files.has(name)) jobs.push({ name, t });
    }
  }
  jobs.sort((a, b) => b.t - a.t); // newest first
  let next = 0, done = 0, failed = 0, shown = Date.now(), saved = Date.now();
  const worker = async () => {
    while (next < jobs.length) {
      const { name, t } = jobs[next++];
      let body;
      try { body = await text(name); } catch (e) { if (++failed > 8 && failed > done) throw e; } // tried again next time
      if (body) for (const a of parseEvents(body)) store.add(a);
      if (body || (body === null && Date.now() - t > 2 * HOUR)) store.files.set(name, Date.now());
      status.progress = `${++done} of ${jobs.length}`;
      if (Date.now() - shown > 2500) { shown = Date.now(); store.consolidate(); onProgress(); }
      if (Date.now() - saved > 15e3) { saved = Date.now(); await save(); } // closing the app early keeps what is loaded
      await new Promise((r) => setTimeout(r)); // keep the screen responsive
    }
  };
  await Promise.all(Array.from({ length: 5 }, worker));
  if (failed && failed === jobs.length) throw new Error('downloads failed');
  store.consolidate();
  store.prune(KEEP_DAYS);
}

window.MobWatchEngine = {
  /** Load whatever is new. Calls onProgress now and then while a long load runs. */
  async update(hours = 24, onProgress = () => {}) {
    listener = onProgress;
    while (running) {
      const enough = runningHours >= hours;
      await running;
      if (enough) return;
    }
    runningHours = hours;
    running = locked(async () => {
      await ready();
      status.updating = true;
      try { await run(hours, () => listener()); status.lastUpdate = Date.now(); status.error = null; } catch (e) { status.error = String(e.message || e); }
      await save();
      status.updating = false; status.progress = null;
    });
    try { await running; } finally { running = null; }
  },
  async list(hours) { await ready(); return { generatedAt: Date.now(), hours, incidents: store.list(Date.now() - hours * HOUR) }; },
  async get(id) { await ready(); return store.get(id); },
  async alerts(q) { await ready(); return store.alerts(q); },
  status,
};
