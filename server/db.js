import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS incidents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL, category TEXT NOT NULL, grp TEXT NOT NULL,
      place TEXT NOT NULL, country TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL,
      precision TEXT NOT NULL,             -- city | region | country
      killed INTEGER, injured INTEGER,
      victims_from TEXT,                   -- headline | article | NULL
      reported_at INTEGER NOT NULL,        -- first report, unix ms
      updated_at INTEGER NOT NULL,         -- latest report, unix ms
      created_at INTEGER NOT NULL,         -- when this server added it
      sources INTEGER NOT NULL DEFAULT 1
    );
    CREATE INDEX IF NOT EXISTS i_updated ON incidents(updated_at);
    CREATE TABLE IF NOT EXISTS articles (
      url TEXT PRIMARY KEY,
      incident_id INTEGER NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
      title TEXT NOT NULL, site TEXT NOT NULL, published_at INTEGER NOT NULL,
      category TEXT NOT NULL, killed INTEGER, injured INTEGER, body_killed INTEGER, body_injured INTEGER
    );
    CREATE INDEX IF NOT EXISTS a_incident ON articles(incident_id);
    CREATE TABLE IF NOT EXISTS seen (key TEXT PRIMARY KEY, at INTEGER NOT NULL);
  `);
  return db;
}
