// Deciding which news reports describe the same event. Used by the server and by the phone app.
import { distanceKm } from './geo.js';
import { CATEGORIES } from './categories.js';

export const HOUR = 3600e3;
const STOP = new Set('the and for with from that this after over into near amid says said say man men woman women people person police cops arrested arrest held charged case news report reports reported killed kills kill dead death deaths die dies died injured injures injuring wounded wounds hurt attack attacks attacked shot shooting shootings murder murdered violence violent least more than about its his her their was were are has have had been who what when where while during day night morning christmas new year year-old old latest live update suspect suspects victim victims investigate investigating investigation'.split(' '));

export function tokens(title) {
  const words = title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || [];
  return new Set(words.filter((w) => (w.length > 2 || /^\d+$/.test(w)) && !STOP.has(w)).map((w) => (/^[a-z]{5,}$/.test(w) ? w.replace(/(ings?|ers?|ed|es|s)$/, '') : w)));
}

export const RANK = { city: 3, region: 2, country: 1 };
const mode = (list) => {
  const n = new Map();
  for (const x of list) if (x !== null && x !== undefined) n.set(x, (n.get(x) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
};
/** Tolls usually rise, so take the highest number that several reports agree on, not just a small minority. */
export function agree(list) {
  const m = mode(list);
  if (!m.length) return null;
  const backed = m.filter(([, c]) => c >= 2 && c >= m[0][1] / 3).map(([v]) => v);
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

/** Same event reported by another outlet: close in time and place, similar headline. */
export function bestMatch(candidates, title, c, loc, v) {
  const tk = tokens(title);
  for (const w of tokens(loc.country)) tk.delete(w);
  const local = tokens(loc.place);
  let best = null;
  for (const i of candidates) {
    const bothCity = loc.precision === 'city' && i.precision === 'city';
    const km = distanceKm(loc, i);
    // Towns in GDELT are sometimes picked from the body, so allow distance only for near-identical headlines.
    const close = bothCity ? km < 40 : true;
    let sim = 0, shared = 0;
    for (const t of i.titles) {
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

/** Work out an incident's type, toll and dates from all its articles. */
export function summarize(arts, first) {
  const category = first?.category ?? mode(arts.map((a) => a.category))[0][0];
  let killed = agree(arts.map((a) => a.killed)), injured = agree(arts.map((a) => a.injured)), from = null;
  if (killed !== null || injured !== null) from = 'headline';
  else {
    killed = mode(arts.map((a) => a.body_killed))[0]?.[0] ?? null;
    injured = mode(arts.map((a) => a.body_injured))[0]?.[0] ?? null;
    if (killed !== null || injured !== null) from = 'article';
  }
  const times = arts.map((a) => a.published_at);
  return { category, grp: CATEGORIES[category].group, killed, injured, victims_from: from, reported_at: Math.min(...times), updated_at: Math.max(...times), sources: new Set(arts.map((a) => a.site)).size };
}

/**
 * Find incidents that turn out to be the same event. Big events arrive in dozens of
 * languages and with slightly different town names, so headlines alone are not enough.
 * `rows` must be sorted by number of sources, largest first. Calls join(big, small) for each pair.
 */
export function joinDuplicates(rows, articlesOf, join) {
  const byCountry = new Map();
  for (const i of rows) {
    const arts = articlesOf(i.id);
    const country = tokens(i.country), n = new Map();
    for (const a of arts) for (const w of tokens(a.title)) if (!country.has(w)) n.set(w, (n.get(w) || 0) + 1);
    const info = {
      ...i,
      // words typical for this incident, not every word any outlet ever used
      words: new Set([...n].filter(([, c]) => c >= Math.max(1, arts.length * 0.15)).map(([w]) => w)),
      numbers: new Set(arts.flatMap((a) => numbers(a.title))),
      tolls: new Set(arts.map((a) => a.killed).filter((k) => k >= 3)),
      foreign: arts.every((a) => a.killed === null && a.injured === null && !/\b(the|in|of|to|after|for|on|at|by)\b/i.test(a.title)),
    };
    byCountry.has(i.country) ? byCountry.get(i.country).push(info) : byCountry.set(i.country, [info]);
  }
  let merged = 0;
  const take = (big, small, better) => {
    join(big, small, better);
    if (better) Object.assign(big, { place: small.place, lat: small.lat, lon: small.lon, precision: small.precision });
    for (const t of small.tolls) big.tolls.add(t);
    small.gone = true;
    merged++;
  };
  for (const list of byCountry.values()) {
    for (let x = 0; x < list.length; x++) {
      const big = list[x];
      if (big.gone) continue;
      for (let y = x + 1; y < list.length; y++) {
        const small = list[y];
        if (small.gone || !sameEvent(big, small)) continue;
        take(big, small, RANK[small.precision] > RANK[big.precision]);
      }
    }
  }
  // A major attack is sometimes filed under a neighbour or the newspaper's own country.
  // The same high toll and shared words give it away. The most reported place wins.
  const major = [...byCountry.values()].flat().filter((i) => !i.gone && i.killed >= 20).sort((a, b) => b.sources - a.sources);
  for (const big of major) {
    for (const small of major) {
      if (big === small || big.gone || small.gone || small.sources > big.sources || big.country === small.country || big.killed !== small.killed) continue;
      if (Math.abs(big.reported_at - small.reported_at) > 48 * HOUR) continue;
      if ([...small.words].filter((w) => big.words.has(w)).length >= 2) take(big, small, false);
    }
  }
  return merged;
}
