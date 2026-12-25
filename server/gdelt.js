import { inflateRawSync } from 'node:zlib';
import { parseGdeltLocations, pickLocation, siteCountry } from './geo.js';
import { victimsFromBody } from './victims.js';

/** Read the single file inside a GDELT zip. */
export function unzipFirst(buf) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a zip file');
  const cd = buf.readUInt32LE(e + 16);
  const method = buf.readUInt16LE(cd + 10), size = buf.readUInt32LE(cd + 20), lh = buf.readUInt32LE(cd + 42);
  const start = lh + 30 + buf.readUInt16LE(lh + 26) + buf.readUInt16LE(lh + 28);
  const data = buf.subarray(start, start + size);
  return method === 0 ? data : inflateRawSync(data, { maxOutputLength: 400e6 });
}

const NAMED = { quot: '"', apos: "'", amp: '&', lt: '<', gt: '>', nbsp: ' ' };
export const decodeEntities = (t) =>
  t.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, h, d, n) => {
    if (n) return NAMED[n.toLowerCase()] ?? m;
    const cp = h ? parseInt(h, 16) : +d;
    return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
  });

export const parseStamp = (s) => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10), +s.slice(10, 12), +s.slice(12, 14));
export const toStamp = (ms) => new Date(ms).toISOString().replace(/[-:T]/g, '').slice(0, 14);

/** Turn a GDELT GKG file into articles for the store. */
export function* parseGkg(text, now = Date.now()) {
  for (const line of text.split('\n')) {
    const c = line.split('\t');
    if (c.length < 27 || c[2] !== '1') continue; // 1 = web article
    const t = c[26].match(/<PAGE_TITLE>(.*?)<\/PAGE_TITLE>/);
    if (!t) continue;
    yield {
      // GDELT stamps a file with the end of its window, which can be slightly ahead of the clock.
      url: c[4], site: c[3], at: Math.min(parseStamp(c[1]), now), title: decodeEntities(t[1]),
      locate: (title) => pickLocation(title, parseGdeltLocations(c[10]), siteCountry(c[3])),
      body: (loc) => victimsFromBody(c[5], loc),
    };
  }
}

const STEP = 15 * 60e3;

export class Gdelt {
  constructor(store, cfg, log) {
    Object.assign(this, { store, cfg, log, name: 'GDELT' });
    this.isSeen = store.db.prepare('SELECT 1 FROM seen WHERE key = ?');
    this.markSeen = store.db.prepare('INSERT OR REPLACE INTO seen VALUES (?, ?)');
  }

  async newest(list) {
    const res = await fetch(`${this.cfg.base}/${list}`, { signal: AbortSignal.timeout(30e3) });
    if (!res.ok) throw new Error(`GDELT list: HTTP ${res.status}`);
    const m = (await res.text()).match(/(\d{14})\.(?:translation\.)?gkg/);
    if (!m) throw new Error('GDELT list: unexpected format');
    return parseStamp(m[1]);
  }

  async file(key) {
    const res = await fetch(`${this.cfg.base}/${key}.gkg.csv.zip`, { signal: AbortSignal.timeout(180e3) });
    if (res.status === 404) return null; // GDELT skips a window now and then
    if (!res.ok) throw new Error(`GDELT ${key}: HTTP ${res.status}`);
    return unzipFirst(Buffer.from(await res.arrayBuffer())).toString('utf8');
  }

  async run() {
    const jobs = [];
    const feeds = [['lastupdate.txt', '']];
    if (this.cfg.translated) feeds.push(['lastupdate-translation.txt', '.translation']);
    for (const [list, suffix] of feeds) {
      const last = await this.newest(list);
      for (let t = last; t > last - this.cfg.backfillHours * 3600e3 || t === last; t -= STEP) {
        const key = toStamp(t) + suffix;
        if (!this.isSeen.get(key)) jobs.push({ key, t });
      }
    }
    jobs.sort((a, b) => b.t - a.t); // newest first, so the map is useful within seconds
    const total = { new: 0, merged: 0, files: 0, failed: 0 };
    let next = 0;
    const worker = async () => {
      while (next < jobs.length) {
        const { key, t } = jobs[next++];
        try {
          const text = await this.file(key);
          if (text !== null) {
            this.store.db.exec('BEGIN');
            try {
              for (const a of parseGkg(text)) { const r = this.store.add(a); if (r in total) total[r]++; }
              this.markSeen.run(key, Date.now());
              this.store.db.exec('COMMIT');
            } catch (e) { this.store.db.exec('ROLLBACK'); throw e; }
            total.files++;
          } else if (Date.now() - t > 2 * 3600e3) this.markSeen.run(key, Date.now());
        } catch (e) { total.failed++; this.log(`GDELT ${key} failed, will retry: ${e.message}`); }
        // Let web requests through between files.
        await new Promise((r) => setImmediate(r));
      }
    };
    // During the first long backfill, tidy up as we go so the map never shows heaps of duplicates.
    const tidy = setInterval(() => this.store.consolidate(), 5000);
    try { await Promise.all(Array.from({ length: 4 }, worker)); } finally { clearInterval(tidy); }
    if (total.failed && !total.files) throw new Error(`all ${total.failed} GDELT downloads failed`);
    return total;
  }
}
