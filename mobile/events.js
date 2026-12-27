import { parseGdeltLocations, pickLocation, siteCountry } from '../server/geo.js';

const ACRONYMS = /\b(idf|bjp|bnp|uk|nypd|lapd|un|ied|cctv|fbi|isis|rsf|nyc|drc|tmc|mp|mla|fir)\b/g;

/** The event files have no headline, but most links spell it out: /man-shot-dead-in-delhi-12345.html */
export function titleFromUrl(url) {
  let path;
  try { path = decodeURIComponent(new URL(url).pathname); } catch { return ''; }
  const best = path.split('/').map((s) => s
    .replace(/\.\w{2,5}$/, '')
    .replace(/[-_+]+/g, ' ')
    .replace(/\b(?=[0-9a-z]*\d)(?=[0-9a-z]*[a-z])[0-9a-z]{8,}\b|\b\d{5,}\b/gi, ' ') // story ids
    .replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}]+/u, '').trim()
    .replace(/^20\d\d( \d{1,2}){1,2} |^(\d ?(st|nd|rd) (ld|lead)|writethru|urgent) (writethru )?/i, '')
    .replace(/(\s\d{1,2}){0,2}\s20\d\d$|\s20\d\d(\s\d{1,2}){1,2}$/, ''))
    .filter((s) => s.split(' ').length >= 4)
    .sort((a, b) => b.length - a.length)[0] || '';
  return best.toLowerCase();
}

/** Give a lower-case headline its capitals back: first letter, place names, common acronyms. */
export function prettyTitle(title, names) {
  let t = title.replace(ACRONYMS, (w) => w.toUpperCase());
  for (const n of names) {
    if (n.length < 3) continue;
    t = t.replace(new RegExp(`(^|\\s)${n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\s|$)`, 'g'), (m, sp) => sp + n);
  }
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const stamp = (s) => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10), +s.slice(10, 12), +s.slice(12, 14));

/** Turn a GDELT event file into articles, one per link. */
export function parseEvents(text, now = Date.now()) {
  const byUrl = new Map();
  for (const line of text.split('\n')) {
    const c = line.split('\t');
    if (c.length < 61) continue;
    const url = c[60].trim();
    let a = byUrl.get(url);
    if (!a) byUrl.set(url, (a = { stamp: c[59], geo: [] }));
    // The place of the event, then of the people involved. Earlier counts for more.
    for (const [k, offset] of [[51, 0], [35, 500], [43, 700]]) {
      if (c[k + 5] && c[k + 6] && +c[k] > 0) a.geo.push([c[k], c[k + 1], c[k + 2], c[k + 3], c[k + 4], c[k + 5], c[k + 6], c[k + 7], offset].join('#'));
    }
  }
  const out = [];
  for (const [url, a] of byUrl) {
    const slug = titleFromUrl(url);
    if (!slug || !a.geo.length) continue;
    const site = new URL(url).hostname.replace(/^www\./, '');
    let locs;
    const all = () => (locs = locs || parseGdeltLocations(a.geo.join(';')));
    out.push({
      url, site, slug, at: Math.min(stamp(a.stamp), now),
      locate: (t) => pickLocation(t, all(), siteCountry(site)),
      names: () => all().flatMap((l) => [l.name, l.country]),
    });
  }
  return out;
}
