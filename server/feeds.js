import { XMLParser } from 'fast-xml-parser';
import { countryPlace, geocodeText, siteCountry } from './geo.js';
import { decodeEntities } from './gdelt.js';

const text = (x) => (x == null ? '' : typeof x === 'object' ? text(x['#text']) : String(x));
const strip = (s) => decodeEntities(s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const when = (s) => { const t = Date.parse(s); return Number.isFinite(t) ? Math.min(t, Date.now()) : Date.now(); };
const MAX_AGE = 7 * 86400e3;

const article = (url, site, at, title, body, cc, home = '') => ({ url, site, at, title, locate: (t) => geocodeText(t, body, cc) ?? (home ? countryPlace(home) : null) });

/** RSS and Atom. */
export function* parseFeed(xml, cc = '') {
  const doc = new XMLParser({ ignoreAttributes: false, processEntities: true }).parse(xml);
  const items = [].concat(doc?.rss?.channel?.item ?? doc?.feed?.entry ?? doc?.['rdf:RDF']?.item ?? []);
  for (const i of items) {
    const link = [].concat(i.link ?? []).map((l) => l?.['@_href'] ?? text(l)).find(Boolean) || '';
    let title = strip(text(i.title));
    const src = strip(text(i.source));
    // Google News appends " - Publisher" to each headline.
    if (src && title.endsWith(` - ${src}`)) title = title.slice(0, -src.length - 3);
    const at = when(text(i.pubDate ?? i.published ?? i.updated ?? i['dc:date']));
    if (!link || !title || at < Date.now() - MAX_AGE) continue;
    yield article(link.trim(), src || host(link), at, title, strip(text(i.description ?? i.summary)), cc || siteCountry(host(link)), cc);
  }
}

export class Rss {
  constructor(store, feed, log) {
    const m = feed.match(/^([A-Za-z]{2})\|(.*)$/);
    this.cc = m ? m[1].toUpperCase() : '';
    this.url = m ? m[2] : feed;
    Object.assign(this, { store, log, name: `RSS ${host(this.url)}` });
  }
  async run() {
    const res = await fetch(this.url, { signal: AbortSignal.timeout(30e3), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; news-map/1.0)', Accept: 'application/rss+xml, application/xml, text/xml' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return addAll(this.store, parseFeed(await res.text(), this.cc));
  }
}

const NEWSAPI_QUERY = '"mob attack" OR lynched OR lynching OR "mob violence" OR riot OR "clashes" OR stabbed OR gunmen OR "shot dead" OR "bomb blast"';

export class NewsApi {
  constructor(store, key, minutes) { Object.assign(this, { store, key, every: minutes * 60e3, last: 0, name: 'NewsAPI' }); }
  async run() {
    if (Date.now() - this.last < this.every) return null; // the free plan allows 100 calls a day
    this.last = Date.now();
    const q = new URLSearchParams({ q: NEWSAPI_QUERY, searchIn: 'title', language: 'en', sortBy: 'publishedAt', pageSize: '100' });
    const res = await fetch(`https://newsapi.org/v2/everything?${q}`, { headers: { 'X-Api-Key': this.key }, signal: AbortSignal.timeout(30e3) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.message || `HTTP ${res.status}`);
    return addAll(this.store, (j.articles || []).map((a) => article(a.url || '', a.source?.name || host(a.url), when(a.publishedAt), a.title || '', a.description || '', siteCountry(host(a.url)))));
  }
}

function addAll(store, articles) {
  const total = { new: 0, merged: 0 };
  store.db.exec('BEGIN');
  try {
    for (const a of articles) { const r = store.add(a); if (r in total) total[r]++; }
    store.db.exec('COMMIT');
  } catch (e) { store.db.exec('ROLLBACK'); throw e; }
  return total;
}
