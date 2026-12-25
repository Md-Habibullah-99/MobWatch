import express from 'express';
import compression from 'compression';
import { CATEGORIES, GROUPS } from './categories.js';

const int = (v, d, lo, hi) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const str = (v) => (typeof v === 'string' ? v.slice(0, 80) : '');

/** Quote for CSV and stop spreadsheets from running a headline as a formula. */
export const csvCell = (v) => {
  let s = v == null ? '' : String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function createApp({ store, status, webDir, retentionDays }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(compression());
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data: https://tile.openstreetmap.org; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    });
    next();
  });
  const maxHours = retentionDays * 24;
  const api = express.Router();
  api.use((req, res, next) => { res.set({ 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-cache' }); next(); });

  api.get('/health', (req, res) => res.json({ ok: true, app: 'mobwatch', retentionDays, ...status }));
  api.get('/categories', (req, res) => res.json({ groups: GROUPS, categories: CATEGORIES }));
  api.get('/incidents', (req, res) => {
    const hours = int(req.query.hours, 24, 1, maxHours);
    res.json({ generatedAt: Date.now(), hours, incidents: store.list({ since: Date.now() - hours * 3600e3 }) });
  });
  api.get('/incidents/:id', (req, res) => {
    const row = store.get(int(req.params.id, 0, 0, Number.MAX_SAFE_INTEGER));
    row ? res.json(row) : res.status(404).json({ error: 'Incident not found' });
  });
  api.get('/alerts', (req, res) => res.json(store.alerts({
    after: req.query.after === undefined ? null : int(req.query.after, 0, 0, Number.MAX_SAFE_INTEGER),
    group: str(req.query.group), country: str(req.query.country), minKilled: int(req.query.minKilled, 0, 0, 1e6),
  })));
  api.get('/export.csv', (req, res) => {
    const hours = int(req.query.hours, 24, 1, maxHours);
    const group = str(req.query.group), category = str(req.query.category), country = str(req.query.country);
    const rows = store.list({ since: Date.now() - hours * 3600e3, limit: 50000 })
      .filter((i) => (!group || i.group === group) && (!category || i.category === category) && (!country || i.country === country));
    const head = ['ID', 'First reported (UTC)', 'Group', 'Category', 'Headline', 'Killed', 'Injured', 'Numbers from', 'Place', 'Country', 'Latitude', 'Longitude', 'Location precision', 'News sites', 'Link'];
    const out = rows.map((i) => [i.id, new Date(i.reportedAt).toISOString().slice(0, 16).replace('T', ' '), GROUPS[i.group], CATEGORIES[i.category].label, i.title, i.killed, i.injured, i.victimsFrom, i.place, i.country, i.lat, i.lon, i.precision, i.sources, store.get(i.id).articles[0]?.url].map(csvCell).join(','));
    res.type('text/csv').set('Content-Disposition', `attachment; filename="mobwatch-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send('\uFEFF' + [head.join(','), ...out].join('\r\n'));
  });
  api.use((req, res) => res.status(404).json({ error: 'Not found' }));
  app.use('/api', api);
  app.use(express.static(webDir, { maxAge: '5m' }));
  app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: 'Server error' }); });
  return app;
}
