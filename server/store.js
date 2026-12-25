import { classify, cleanTitle } from './classify.js';
import { victimsFromTitle } from './victims.js';
import { distanceKm } from './geo.js';
import { CATEGORIES } from './categories.js';

const HOUR = 3600e3;
const STOP = new Set('the and for with from that this after over into near amid says said say man men woman women people person police cops arrested arrest held charged case news report reports reported killed kills kill dead death deaths die dies died injured injures injuring wounded wounds hurt attack attacks attacked shot shooting shootings murder murdered violence violent least more than about its his her their was were are has have had been who what when where while during day night morning christmas new year year-old old latest live update suspect suspects victim victims investigate investigating investigation'.split(' '));

export function tokens(title) {
  const words = title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || [];
  return new Set(words.filter((w) => (w.length > 2 || /^\d+$/.test(w)) && !STOP.has(w)).map((w) => (/^[a-z]{5,}$/.test(w) ? w.replace(/(ings?|ers?|ed|es|s)$/, '') : w)));
}

const RANK = { city: 3, region: 2, country: 1 };
const mode = (list) => {
  const n = new Map();
  for (const x of list) if (x !== null && x !== undefined) n.set(x, (n.get(x) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
};
/** Tolls usually rise, so take the highest number that at least two reports agree on. */
export function agree(list) {
  const m = mode(list);
  if (!m.length) return null;
  const backed = m.filter(([, c]) => c >= 2).map(([v]) => v);
  return backed.length ? Math.max(...backed) : m[0][0];
}

/** Numbers in a headline, whatever script the digits are written in. */
function numbers(title) {
  const t = title.replace(/\p{Nd}/gu, (d) => {
    let z = d.codePointAt(0);
    while (/\p{Nd}/u.test(String.fromCodePoint(z - 1)) && d.codePointAt(0) - z < 9) z--;
    return String(d.codePointAt(0) - z);
  });
  return (t.match(/(?<![\d.:,-])\d{1,3}(?![\d.:,-]|\p{L})/gu) || []).map(Number).filter((n) => n >= 3);
}

function sameEvent(big, s) {
  if (Math.abs(big.reported_at - s.reported_at) > 48 * HOUR) return false;
  if (big.grp !== s.grp && !(big.killed >= 5 && big.killed === s.killed)) return false;
  const bothCity = big.precision === 'city' && s.precision === 'city';
  const km = distanceKm(big, s);
  if (bothCity && km > (big.grp === 'conflict' ? 200 : 40)) return false;
  let shared = 0;
  for (const w of s.words) if (big.words.has(w)) shared++;
  const sim = shared / Math.max(3, Math.min(big.words.size, s.words.size));
  if (shared >= 3 && sim >= 0.6) return true;
  // Same toll of three or more in the same area, with something else in common.
  if (s.tolls.size && [...s.tolls].some((t) => big.tolls.has(t)) && (shared >= 2 || (shared >= 1 && Math.max(...s.tolls) >= 10))) return true;
  if (big.category === s.category && s.foreign && big.sources >= 5) {
    if ([...s.numbers].some((n) => big.tolls.has(n))) return true;
    // A vague foreign-language report of the kind of event that currently dominates that country's news.
    if (big.sources >= 25 && (!bothCity || km < 60)) return true;
  }
  return false;
}

export class Store {
  constructor(db) {
    this.db = db;
    this.q = {
      hasUrl: db.prepare('SELECT 1 FROM articles WHERE url = ?'),
      near: db.prepare('SELECT i.*, (SELECT json_group_array(title) FROM (SELECT DISTINCT title FROM articles WHERE incident_id = i.id LIMIT 25)) titles FROM incidents i WHERE country = ? AND updated_at > ? AND reported_at < ?'),
      addInc: db.prepare('INSERT INTO incidents (title,category,grp,place,country,lat,lon,precision,killed,injured,victims_from,reported_at,updated_at,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)'),
      addArt: db.prepare('INSERT OR IGNORE INTO articles VALUES (?,?,?,?,?,?,?,?,?,?)'),
      arts: db.prepare('SELECT * FROM articles WHERE incident_id = ? ORDER BY published_at'),
      upd: db.prepare('UPDATE incidents SET category=?, grp=?, killed=?, injured=?, victims_from=?, reported_at=?, updated_at=?, sources=? WHERE id=?'),
      place: db.prepare('UPDATE incidents SET place=?, country=?, lat=?, lon=?, precision=? WHERE id=?'),
    };
  }

  /**
   * Add one news article. `a.locate()` is only called for articles that pass the
   * classifier, because placing a story is the expensive step.
   * @returns {'new'|'merged'|'skipped'}
   */
  add(a) {
    if (!/^https?:\/\//i.test(a.url)) return 'skipped';
    const c = classify(a.title, { now: new Date(a.at) });
    if (!c || this.q.hasUrl.get(a.url)) return 'skipped';
    const title = cleanTitle(a.title);
    const loc = a.locate(title);
    if (!loc) return 'skipped';
    const v = victimsFromTitle(title);
    const body = a.body?.(loc) ?? { killed: null, injured: null };
    const match = this.findMatch(title, c, loc, v, a.at);
    if (!match && c.weak) return 'skipped';

    let id = match?.id;
    if (!match) {
      id = Number(this.q.addInc.run(title, c.category, c.group, loc.place, loc.country, loc.lat, loc.lon, loc.precision, null, null, null, a.at, a.at, Date.now()).lastInsertRowid);
    } else if (RANK[loc.precision] > RANK[match.precision] && !c.weak) {
      this.q.place.run(loc.place, loc.country, loc.lat, loc.lon, loc.precision, id);
    }
    this.q.addArt.run(a.url, id, title, a.site, a.at, c.category, v.killed, v.injured, body.killed, body.injured);
    this.refresh(id, match ? null : c);
    return match ? 'merged' : 'new';
  }

  /** Same event reported by another outlet: close in time and place, similar headline. */
  findMatch(title, c, loc, v, at) {
    const tk = tokens(title);
    for (const w of tokens(loc.country)) tk.delete(w);
    const local = tokens(loc.place);
    let best = null;
    for (const i of this.q.near.all(loc.country, at - 48 * HOUR, at + 48 * HOUR)) {
      const bothCity = loc.precision === 'city' && i.precision === 'city';
      const km = distanceKm(loc, i);
      // Towns in GDELT are sometimes picked from the body, so allow distance only for near-identical headlines.
      const close = bothCity ? km < 40 : true;
      let sim = 0, shared = 0;
      for (const t of JSON.parse(i.titles)) {
        if (t === title) { sim = 1; shared = 9; break; }
        const o = tokens(t);
        let n = 0;
        for (const w of tk) if (o.has(w) && !local.has(w)) n++;
        const s = n / Math.max(3, Math.min(tk.size, o.size));
        if (s > sim || (s === sim && n > shared)) { sim = s; shared = n; }
      }
      const sameToll = v.killed !== null && v.killed > 1 && v.killed === i.killed;
      const sameKind = c.category === i.category;
      const ok = close
        ? (bothCity && ((sameKind && (shared >= 2 || (shared >= 1 && sameToll))) || (shared >= 3 && sim >= 0.45))) ||
          (!bothCity && ((shared >= 3 && sim >= 0.5) || (shared >= 2 && sim >= 0.4 && (sameToll || (sameKind && km < 40)))))
        : (shared >= 4 && sim >= 0.65) || (shared >= 2 && sim >= 0.4 && sameToll && v.killed > 3);
      if (!ok) continue;
      const score = sim + (close ? 0.3 : 0) + (sameKind ? 0.2 : 0) + (sameToll ? 0.3 : 0);
      if (!best || score > best.score) best = { ...i, score };
    }
    return best;
  }

  refresh(id, first) {
    const arts = this.q.arts.all(id);
    const category = first?.category ?? mode(arts.map((a) => a.category))[0][0];
    const grp = CATEGORIES[category].group;
    let killed = agree(arts.map((a) => a.killed)), injured = agree(arts.map((a) => a.injured)), from = null;
    if (killed !== null || injured !== null) from = 'headline';
    else {
      killed = mode(arts.map((a) => a.body_killed))[0]?.[0] ?? null;
      injured = mode(arts.map((a) => a.body_injured))[0]?.[0] ?? null;
      if (killed !== null || injured !== null) from = 'article';
    }
    const sites = new Set(arts.map((a) => a.site)).size;
    this.q.upd.run(category, grp, killed, injured, from, arts[0].published_at, arts.at(-1).published_at, sites, id);
  }

  /**
   * Second pass: join incidents that turn out to be the same event. Big events arrive in
   * dozens of languages and with slightly different town names, so headlines alone are not enough.
   */
  consolidate(hours = 72) {
    const rows = this.db.prepare('SELECT * FROM incidents WHERE updated_at > ? ORDER BY sources DESC, id').all(Date.now() - hours * HOUR);
    const info = rows.map((i) => {
      const arts = this.q.arts.all(i.id);
      const country = tokens(i.country), n = new Map();
      for (const a of arts) for (const w of tokens(a.title)) if (!country.has(w)) n.set(w, (n.get(w) || 0) + 1);
      return {
        ...i,
        // words typical for this incident, not every word any outlet ever used
        words: new Set([...n].filter(([, c]) => c >= Math.max(1, arts.length * 0.15)).map(([w]) => w)),
        numbers: new Set(arts.flatMap((a) => numbers(a.title))),
        tolls: new Set(arts.map((a) => a.killed).filter((k) => k >= 3)),
        foreign: arts.every((a) => a.killed === null && a.injured === null && !/\b(the|in|of|to|after|for|on|at|by)\b/i.test(a.title)),
      };
    });
    const byCountry = Map.groupBy(info, (i) => i.country);
    let merged = 0;
    for (const list of byCountry.values()) {
      for (let x = 0; x < list.length; x++) {
        const big = list[x];
        if (big.gone) continue;
        for (let y = x + 1; y < list.length; y++) {
          const s = list[y];
          if (s.gone || !sameEvent(big, s)) continue;
          this.db.prepare('UPDATE articles SET incident_id = ? WHERE incident_id = ?').run(big.id, s.id);
          this.db.prepare('DELETE FROM incidents WHERE id = ?').run(s.id);
          if (RANK[s.precision] > RANK[big.precision]) {
            this.q.place.run(s.place, s.country, s.lat, s.lon, s.precision, big.id);
            Object.assign(big, { place: s.place, lat: s.lat, lon: s.lon, precision: s.precision });
          }
          for (const t of s.tolls) big.tolls.add(t);
          s.gone = true;
          this.refresh(big.id);
          merged++;
        }
      }
    }
    return merged;
  }

  list({ since, limit = 5000 }) {
    return this.db.prepare(`SELECT id,title,category,grp AS "group",place,country,lat,lon,precision,killed,injured,victims_from AS victimsFrom,reported_at AS reportedAt,updated_at AS updatedAt,sources
      FROM incidents WHERE updated_at >= ? ORDER BY updated_at DESC, id DESC LIMIT ?`).all(since, limit);
  }

  get(id) {
    const row = this.db.prepare('SELECT *, grp AS "group" FROM incidents WHERE id = ?').get(id);
    if (!row) return null;
    const { lat, lon, title, category, group, place, country, precision, killed, injured, sources } = row;
    const articles = this.q.arts.all(id).reverse().map((a) => ({ url: a.url, title: a.title, site: a.site, at: a.published_at }));
    return { id, title, category, group, place, country, lat, lon, precision, killed, injured, sources, victimsFrom: row.victims_from, reportedAt: row.reported_at, updatedAt: row.updated_at, articles };
  }

  alerts({ after, group, country, minKilled = 0, limit = 20 }) {
    const maxId = this.db.prepare('SELECT COALESCE(MAX(id),0) m FROM incidents').get().m;
    if (after === null) return { cursor: maxId, incidents: [] };
    const incidents = this.db.prepare(`SELECT id,title,category,grp AS "group",place,killed,injured FROM incidents
      WHERE id > ? AND reported_at > ? AND (? = '' OR grp = ?) AND (? = '' OR country = ?) AND COALESCE(killed,0) >= ? ORDER BY id DESC LIMIT ?`)
      .all(after, Date.now() - 24 * HOUR, group, group, country, country, minKilled, limit);
    return { cursor: maxId, incidents };
  }

  prune(days) {
    const t = Date.now() - days * 24 * HOUR;
    this.db.prepare('DELETE FROM incidents WHERE updated_at < ?').run(t);
    this.db.prepare('DELETE FROM seen WHERE at < ?').run(t);
  }
}
