// The bot's state in one SQLite file: sign-ins, research, alerts and reports. It holds account access, so it stays out of git.
import { chmodSync, mkdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

const FILE = 'data/bot.db'

// Each entry runs once, in order, and is never edited after release: add a new one instead
const MIGRATIONS = [
  `CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
   CREATE TABLE users (telegram_id INTEGER PRIMARY KEY, timezone TEXT, workspace_id TEXT, blocked INTEGER NOT NULL DEFAULT 0);
   CREATE TABLE accounts (telegram_id INTEGER PRIMARY KEY, access TEXT NOT NULL, refresh TEXT NOT NULL, expires_at INTEGER NOT NULL);
   CREATE TABLE runs (telegram_id INTEGER PRIMARY KEY, run TEXT NOT NULL);
   CREATE TABLE threads (message_key TEXT PRIMARY KEY, thread TEXT NOT NULL, created_at INTEGER NOT NULL);
   CREATE TABLE watches (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     telegram_id INTEGER NOT NULL,
     kind TEXT NOT NULL CHECK (kind IN ('token', 'wallet')),
     network TEXT NOT NULL,
     address TEXT NOT NULL,
     label TEXT NOT NULL,
     pool TEXT,
     rules TEXT NOT NULL,
     fired TEXT NOT NULL DEFAULT '{}',
     cursor TEXT,
     muted_until INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL,
     UNIQUE (telegram_id, kind, network, address)
   );
   CREATE TABLE samples (network TEXT NOT NULL, address TEXT NOT NULL, at INTEGER NOT NULL, price REAL, liquidity REAL);
   CREATE INDEX samples_by_token ON samples (network, address, at);
   CREATE TABLE seen (key TEXT PRIMARY KEY, at INTEGER NOT NULL);
   CREATE TABLE reports (
     telegram_id INTEGER NOT NULL,
     workspace_id TEXT NOT NULL,
     notebook_id TEXT NOT NULL,
     title TEXT NOT NULL,
     last_run TEXT,
     once INTEGER NOT NULL DEFAULT 0,
     checked_at INTEGER NOT NULL DEFAULT 0,
     PRIMARY KEY (telegram_id, notebook_id)
   );`,
]

mkdirSync('data', { recursive: true, mode: 0o700 })
export const db = new DatabaseSync(FILE)
chmodSync(FILE, 0o600)
db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000')

export function transaction<T>(work: () => T): T {
  db.exec('BEGIN')
  try {
    const result = work()
    db.exec('COMMIT')
    return result
  }
  catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

const { user_version: version } = db.prepare('PRAGMA user_version').get() as { user_version: number }
MIGRATIONS.slice(version).forEach((sql, index) => transaction(() => {
  db.exec(sql)
  db.exec(`PRAGMA user_version = ${version + index + 1}`)
}))

// Remembers a key once; true the first time it is seen
export function firstSight(key: string) {
  return db.prepare('INSERT OR IGNORE INTO seen (key, at) VALUES (?, ?)').run(key, Date.now()).changes > 0
}
