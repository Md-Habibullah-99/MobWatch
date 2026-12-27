import { classify, cleanTitle } from './classify.js';
import { victimsFromTitle } from './victims.js';
import { HOUR, RANK, bestMatch, joinDuplicates, summarize } from './merge.js';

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
    const near = this.q.near.all(loc.country, a.at - 48 * HOUR, a.at + 48 * HOUR).map((i) => ({ ...i, titles: JSON.parse(i.titles) }));
    const match = bestMatch(near, title, c, loc, v);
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

  refresh(id, first) {
    const s = summarize(this.q.arts.all(id), first);
    this.q.upd.run(s.category, s.grp, s.killed, s.injured, s.victims_from, s.reported_at, s.updated_at, s.sources, id);
  }

  /** Second pass over recent incidents, joining duplicates the first pass missed. */
  consolidate(hours = 72) {
    const rows = this.db.prepare('SELECT * FROM incidents WHERE updated_at > ? ORDER BY sources DESC, id').all(Date.now() - hours * HOUR);
    return joinDuplicates(rows, (id) => this.q.arts.all(id), (big, small, better) => {
      this.db.prepare('UPDATE articles SET incident_id = ? WHERE incident_id = ?').run(big.id, small.id);
      this.db.prepare('DELETE FROM incidents WHERE id = ?').run(small.id);
      if (better) this.q.place.run(small.place, small.country, small.lat, small.lon, small.precision, big.id);
      this.refresh(big.id);
    });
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
