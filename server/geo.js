import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

// FIPS country codes (GDELT uses these, not ISO) and centre points of often-reported regions.
const { fips: FIPS, regions: REGIONS } = JSON.parse(readFileSync(new URL('./places.json', import.meta.url), 'utf8'));

const RENAME = { Burma: 'Myanmar', 'Bahamas, The': 'Bahamas', 'Gambia, The': 'Gambia', 'Myanmar (Burma)': 'Myanmar', 'Türkiye': 'Turkey', 'Congo - Kinshasa': 'DR Congo', 'Congo - Brazzaville': 'Congo', 'Democratic Republic Of The Congo': 'DR Congo', 'Democratic Republic Of Congo': 'DR Congo', Zaire: 'DR Congo', "Cote D'Ivoire": 'Ivory Coast', "Cote D'ivoire": 'Ivory Coast', 'Côte d’Ivoire': 'Ivory Coast', 'Trinidad And Tobago': 'Trinidad & Tobago', 'Bosnia-Herzegovina': 'Bosnia & Herzegovina', 'West Bank': 'Palestinian Territories', 'Gaza Strip': 'Palestinian Territories', 'Hong Kong SAR China': 'Hong Kong', Czechia: 'Czech Republic', Macedonia: 'North Macedonia', Swaziland: 'Eswatini' };
export const normCountry = (c) => RENAME[c] || c;

// GDELT still uses these retired names.
const PROVINCE = { 'North-West Frontier': 'Khyber Pakhtunkhwa', 'Federally Administered Tribal Areas': 'Khyber Pakhtunkhwa', Uttaranchal: 'Uttarakhand', Orissa: 'Odisha', Bombay: 'Mumbai', Calcutta: 'Kolkata', Madras: 'Chennai' };

const GAZA = (lat, lon) => lat > 31.2 && lat < 31.6 && lon > 34.2 && lon < 34.57;

export function distanceKm(a, b) {
  const r = Math.PI / 180;
  const s = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(s)));
}

const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Parse GDELT's V2 locations: type#name#cc#adm1#adm2#lat#lon#id#offset */
export function parseGdeltLocations(field) {
  const map = new Map();
  for (const p of String(field || '').split(';')) {
    const f = p.split('#');
    if (f.length < 9) continue;
    const lat = +f[5], lon = +f[6], type = +f[0];
    if (!f[5] || !f[6] || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const key = f[7] || f[1];
    const hit = map.get(key);
    if (hit) { hit.count++; hit.offset = Math.min(hit.offset, +f[8]); continue; }
    const parts = f[1].split(', ');
    // GDELT marks regions such as "United Kingdom (General)" that have no real point.
    const general = /\(General\)/.test(f[1]);
    // Country names come from the code: GDELT's own label can be a demonym ("Pakistani").
    let country = FIPS[f[2]] || normCountry(parts.at(-1));
    if (parts[0] === 'Hindustan') continue; // newspaper name, not a place
    if (GAZA(lat, lon)) country = 'Palestinian Territories';
    const precision = type === 1 ? 'country' : type === 2 || type === 5 || general ? 'region' : 'city';
    // Skip "(General)" labels, names GDELT garbled ("SãPaulo", "Qa?Arif") and repeats of the country.
    const bits = parts.slice(0, -1).map((x) => PROVINCE[x] || x).filter((x, n) => !/\(General\)/.test(x) && (n === 0 || (!/\?|[\u00c0-\u024f]\p{Lu}/u.test(x) && !country.includes(x))));
    const place = type === 1 ? country : [...new Set([...bits.slice(0, 2), country])].join(', ');
    map.set(key, { name: parts[0], place, country, lat, lon, precision, count: 1, offset: +f[8] });
  }
  return [...map.values()];
}

const US_STATE = /, (AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|IA|ID|IL|KS|KY|LA|MA|MD|ME|MI|MN|MO|MS|MT|NC|ND|NE|NH|NJ|NM|NV|NY|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VA|VT|WA|WI|WV|WY)\b/;
const RANK = { city: 3, region: 2, country: 1 };

/** Choose where the incident happened. A place named in the headline beats anything in the body. */
export function pickLocation(title, locs, hintCc = '') {
  // "Davidson, NC" can only be in the United States.
  if (US_STATE.test(title)) locs = locs.filter((l) => l.country === 'United States');
  const t = fold(title);
  let best = null;
  for (const l of locs) {
    const nm = fold(l.name);
    if (nm.length < 3) continue;
    // "Nasarawa" in a headline is the state, not the small town of the same name elsewhere.
    if (l.precision === 'city' && loadGazetteer().regions.get(nm)?.country === l.country) continue;
    const m = t.match(new RegExp(`(?:^|[^\\p{L}])(?:(in|at|near|of|from)\\s+(?:[\\w'’.-]+\\s+){0,3}?)?${esc(nm)}(?:$|[^\\p{L}])`, 'u'));
    if (!m) continue;
    const s = (m[1] ? 4 : 0) + RANK[l.precision] * 2 + Math.min(l.count, 5) / 5;
    if (!best || s > best.s) best = { l, s };
  }
  if (best && best.l.precision === 'city') return best.l;
  const named = geocodeText(title, '', hintCc);
  if (named && named.precision !== 'country' && (!best || best.l.country === named.country)) return named;
  if (!best && named) best = { l: named };
  if (!locs.length) return best?.l ?? null;

  // Otherwise the country that dominates the story, then its most prominent specific place.
  const weight = (l) => l.count + (l.offset < 400 ? 4 : l.offset < 1200 ? 1.5 : 0);
  let country = best?.l.country;
  if (!country) {
    const w = {};
    for (const l of locs) w[l.country] = (w[l.country] || 0) + weight(l);
    const local = hintCc && countryName(hintCc);
    if (w[local]) w[local] += 4;
    country = Object.entries(w).sort((a, b) => b[1] - a[1])[0][0];
  }
  const pool = locs.filter((l) => l.country === country);
  // Only trust a town from the body when it is mentioned early on.
  const early = pool.filter((l) => l.precision === 'city' && l.offset < 900).sort((a, b) => weight(b) - weight(a) || a.offset - b.offset);
  if (early[0]) return early[0];
  if (best) return best.l;
  if (!pool.length) return null;
  return pool.sort((a, b) => RANK[b.precision] * (b.offset < 1500) - RANK[a.precision] * (a.offset < 1500) || weight(b) - weight(a))[0];
}

/* ---------- Offline gazetteer, for feeds that carry no coordinates ---------- */
let gaz = null;
const COMMON = new Set('police man of the bar best most mobile nice reading bath of born same many central north south east west university hope march may along split van bay orange liberal normal home price media sale bus male enterprise independence victoria sun moon grove hill lake river park garden city market union temple justice commerce opportunity columbia as is us un she he will date deal tall young battle gap san santa new old black white green brown gay love opp hit dead lead ware house court ham lima buffalo'.split(' '));

function loadGazetteer() {
  if (gaz) return gaz;
  const cities = createRequire(import.meta.url)('all-the-cities');
  const names = new Intl.DisplayNames(['en'], { type: 'region' });
  const byName = new Map(), agg = {};
  for (const c of cities) {
    const [lon, lat] = c.loc.coordinates;
    const a = (agg[c.country] ??= { lat: 0, lon: 0, w: 0, best: 0 });
    if (c.population > a.best) Object.assign(a, { lat, lon, best: c.population });
    if (c.population < 3000) continue;
    const k = fold(c.name);
    if (k.length < 3 || COMMON.has(k)) continue;
    const e = { name: c.name, cc: c.country, lat, lon, pop: c.population };
    byName.has(k) ? byName.get(k).push(e) : byName.set(k, [e]);
  }
  const countries = new Map(), nameOf = {};
  for (const cc of Object.keys(agg)) {
    const n = normCountry(names.of(cc));
    nameOf[cc] = n;
    countries.set(fold(n), { cc, name: n, lat: agg[cc].lat, lon: agg[cc].lon });
  }
  for (const [alias, cc] of [['uk', 'GB'], ['britain', 'GB'], ['usa', 'US'], ['u.s.', 'US'], ['gaza', 'PS'], ['west bank', 'PS']]) {
    countries.set(alias, { ...countries.get(fold(nameOf[cc])), cc });
  }
  const regions = new Map(REGIONS.map(([alias, name, country, lat, lon]) => [fold(alias), { name, place: `${name}, ${country}`, country, lat, lon, precision: 'region' }]));
  return (gaz = { regions, byName, countries, nameOf });
}

export const countryName = (cc) => loadGazetteer().nameOf[cc] || null;

/** Centre of a country, for local feeds whose headline names no place we know. */
export function countryPlace(cc) {
  const c = [...loadGazetteer().countries.values()].find((x) => x.cc === cc);
  return c ? { name: c.name, place: c.name, country: c.name, lat: c.lat, lon: c.lon, precision: 'country' } : null;
}

/** Country a news site belongs to, from its domain ("dailytrust.com.ng" gives NG). */
export function siteCountry(host) {
  const tld = String(host || '').split('.').at(-1).toUpperCase();
  if (tld === 'UK') return 'GB';
  return /^(CO|IO|TV|ME|AI|CC|FM|LY|TO|WS|LA|GG)$/.test(tld) || tld.length !== 2 ? '' : tld;
}

export function geocodeText(title, body = '', hintCc = '') {
  const g = loadGazetteer();
  const scan = (text) => {
    const words = [...String(text).matchAll(/[\p{L}][\p{L}'’.-]*/gu)];
    const found = [];
    let country = null, region = null;
    for (let i = 0; i < words.length; i++) {
      for (let n = 3; n >= 1; n--) {
        const w = words.slice(i, i + n);
        if (w.length < n || !/^\p{Lu}/u.test(w[0][0]) || !/^\p{Lu}/u.test(w.at(-1)[0])) continue;
        const raw = w.map((x) => x[0]).join(' ').replace(/['’]s$/, '').replace(/[.]$/, '');
        const k = fold(raw);
        const rg = g.regions.get(k);
        if (rg && (k.length > 2 || raw === raw.toUpperCase())) { region ??= rg; i += n - 1; break; }
        const c = g.countries.get(k);
        if (c) { country ??= c; i += n - 1; break; }
        const hits = g.byName.get(k);
        if (hits) { found.push({ hits, prep: /^(in|at|near)$/i.test(words[i - 1]?.[0] || '') }); i += n - 1; break; }
      }
    }
    if (region) country ??= g.countries.get(fold(region.country));
    return { found, country, region };
  };
  const a = scan(title), b = scan(body);
  const cc = a.country?.cc || b.country?.cc || hintCc;
  for (const set of [a.found, b.found]) {
    const opts = set.map((f) => {
      const inCc = cc ? f.hits.filter((h) => h.cc === cc) : [];
      const sorted = (inCc.length ? inCc : f.hits).toSorted((x, y) => y.pop - x.pop);
      const top = sorted[0];
      // Without a country to go on, a shared name is only used when one place clearly dominates.
      if (!inCc.length && (cc || (sorted[1] && sorted[1].cc !== top.cc && sorted[1].pop * 5 > top.pop))) return { ok: false };
      return { top, s: (inCc.length ? 4 : 0) + (f.prep ? 3 : 0) + Math.log10(top.pop) / 4, ok: inCc.length || (f.prep && top.pop > 20000) || top.pop > 300000 };
    }).filter((o) => o.ok).sort((x, y) => y.s - x.s);
    if (opts[0]) {
      const { top } = opts[0], country = g.nameOf[top.cc];
      return { name: top.name, place: `${top.name}, ${country}`, country, lat: top.lat, lon: top.lon, precision: 'city' };
    }
  }
  const rg = a.region || b.region;
  if (rg) return rg;
  const c = a.country || b.country;
  return c ? { name: c.name, place: c.name, country: c.name, lat: c.lat, lon: c.lon, precision: 'country' } : null;
}
