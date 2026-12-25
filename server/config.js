import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
if (existsSync(root + '.env')) process.loadEnvFile(root + '.env');

const env = process.env;
const num = (v, d) => (v !== undefined && v !== '' && Number.isFinite(+v) ? +v : d);
const bool = (v, d) => (v === undefined || v === '' ? d : /^(1|true|yes|on)$/i.test(v));

export const config = {
  root,
  port: num(env.PORT, 8080),
  dbPath: env.DB_PATH || root + 'data/mobwatch.db',
  retentionDays: num(env.RETENTION_DAYS, 30),
  pollMinutes: Math.max(1, num(env.POLL_MINUTES, 5)),
  gdelt: {
    enabled: bool(env.GDELT_ENABLED, true),
    // Google's own mirror of the GDELT feed: HTTPS and fast.
    base: env.GDELT_BASE || 'https://storage.googleapis.com/data.gdeltproject.org/gdeltv2',
    backfillHours: num(env.BACKFILL_HOURS, 24),
    translated: bool(env.GDELT_TRANSLATED, true),
  },
  // Comma separated. An entry may start with a two-letter country code and "|",
  // e.g. "NG|https://example.com/rss", which helps place ambiguous town names.
  rssFeeds: (env.RSS_FEEDS || '').split(',').map((s) => s.trim()).filter(Boolean),
  newsApiKey: env.NEWSAPI_KEY || '',
  newsApiMinutes: num(env.NEWSAPI_MINUTES, 30),
};
