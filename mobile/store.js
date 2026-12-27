import { classify, cleanTitle } from '../server/classify.js';
import { victimsFromTitle } from '../server/victims.js';
import { HOUR, RANK, bestMatch, joinDuplicates, summarize } from '../server/merge.js';
import { prettyTitle } from './events.js';

const MAX_ARTICLES = 25;

/** Same rules as server/store.js, kept in memory and saved as one record on the phone. */
export class PhoneStore {
  constructor(saved) {
    this.rows = new Map((saved?.rows || []).map((r) => [r.id, r]));
    this.nextId = saved?.nextId || 1;
    this.files = new Map(saved?.files || []); // file name -> when it was read
    this.urls = new Set();
    for (const r of this.rows.values()) for (const a of r.articles) this.urls.add(a.url);
  }
  toJSON() { return { rows: [...this.rows.values()], nextId: this.nextId, files: [...this.files] }; }

  add(a) {
    if (this.urls.has(a.url) || !/^https?:\/\//i.test(a.url)) return false;
    const c = classify(a.slug, { now: new Date(a.at) });
    if (!c) return false;
    const loc = a.locate(cleanTitle(a.slug));
    if (!loc) return false;
    const title = prettyTitle(cleanTitle(a.slug), a.names());
    const v = victimsFromTitle(title);
    const near = [];
    for (const r of this.rows.values()) {
      if (r.country === loc.country && r.updated_at > a.at - 48 * HOUR && r.reported_at < a.at + 48 * HOUR) near.push({ ...r, titles: r.articles.map((x) => x.title) });
    }
    const hit = bestMatch(near, title, c, loc, v);
    if (!hit && c.weak) return false;
    const { place, country, lat, lon, precision } = loc;
    let r = hit && this.rows.get(hit.id);
    if (!r) {
      r = { id: this.nextId++, title, place, country, lat, lon, precision, articles: [], sites: [] };
      this.rows.set(r.id, r);
    } else if (RANK[precision] > RANK[r.precision] && !c.weak) Object.assign(r, { place, country, lat, lon, precision });
    r.articles.push({ url: a.url, title, site: a.site, published_at: a.at, category: c.category, killed: v.killed, injured: v.injured, body_killed: null, body_injured: null });
    this.urls.add(a.url);
    this.refresh(r, hit ? null : c);
    return true;
  }

  refresh(r, first) {
    r.sites = [...new Set([...r.sites, ...r.articles.map((a) => a.site)])];
    const s = summarize(r.articles, first);
    // Trimmed articles must not make the incident look newer or less reported.
    Object.assign(r, s, { sources: r.sites.length, reported_at: Math.min(r.reported_at ?? Infinity, s.reported_at) });
    if (r.articles.length > MAX_ARTICLES) r.articles = r.articles.sort((a, b) => b.published_at - a.published_at).slice(0, MAX_ARTICLES);
  }

  consolidate() {
    const since = Date.now() - 72 * HOUR;
    const rows = [...this.rows.values()].filter((r) => r.updated_at > since).sort((a, b) => b.sources - a.sources || a.id - b.id);
    return joinDuplicates(rows, (id) => this.rows.get(id).articles, (big, small, better) => {
      const b = this.rows.get(big.id), s = this.rows.get(small.id);
      if (better) Object.assign(b, { place: s.place, lat: s.lat, lon: s.lon, precision: s.precision });
      b.articles = b.articles.concat(s.articles);
      b.sites = [...new Set([...b.sites, ...s.sites])];
      b.reported_at = Math.min(b.reported_at, s.reported_at);
      this.rows.delete(s.id);
      this.refresh(b);
    });
  }

  prune(days) {
    const t = Date.now() - days * 24 * HOUR;
    for (const r of this.rows.values()) if (r.updated_at < t) { this.rows.delete(r.id); for (const a of r.articles) this.urls.delete(a.url); }
    for (const [k, at] of this.files) if (at < t) this.files.delete(k);
  }

  list(since) {
    return [...this.rows.values()].filter((r) => r.updated_at >= since).sort((a, b) => b.updated_at - a.updated_at || b.id - a.id).map((r) => this.view(r));
  }
  view(r) {
    const { id, title, category, place, country, lat, lon, precision, killed, injured, sources } = r;
    return { id, title, category, group: r.grp, place, country, lat, lon, precision, killed, injured, sources, victimsFrom: r.victims_from, reportedAt: r.reported_at, updatedAt: r.updated_at };
  }
  get(id) {
    const r = this.rows.get(id);
    return r && { ...this.view(r), articles: r.articles.slice().sort((a, b) => b.published_at - a.published_at).map((a) => ({ url: a.url, title: a.title, site: a.site, at: a.published_at })) };
  }
  get cursor() { return this.nextId - 1; }
  alerts({ after, group, country, minKilled }) {
    const since = Date.now() - 24 * HOUR;
    const incidents = after < 0 ? [] : [...this.rows.values()].filter((r) => r.id > after && r.reported_at > since && (!group || r.grp === group) && (!country || r.country === country) && (r.killed || 0) >= minKilled)
      .sort((a, b) => b.id - a.id).slice(0, 20).map((r) => ({ id: r.id, title: r.title, place: r.place, killed: r.killed }));
    return { cursor: this.cursor, incidents };
  }
}
