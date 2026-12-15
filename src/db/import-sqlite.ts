// Brings over what the SQLite version kept in data/bot.db, once: the file is renamed afterwards.
// Postgres reads SQLite's 0/1 as booleans and its JSON text as jsonb, so rows are copied as they are.
import type { DataSource } from 'typeorm'
import { existsSync, renameSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { logger } from '#root/logger.js'

const FILE = 'data/bot.db'
const TABLES = ['settings', 'users', 'accounts', 'runs', 'threads', 'watches', 'samples', 'seen', 'reports']
// An SQLite column Postgres no longer has
const DROPPED = new Set(['checked_at'])

export async function importSqlite(db: DataSource) {
  if (!existsSync(FILE))
    return
  const old = new DatabaseSync(FILE, { readOnly: true })
  const counts: Record<string, number> = {}
  await db.transaction(async (manager) => {
    for (const table of TABLES) {
      const rows = old.prepare(`SELECT * FROM ${table}`).all()
      for (const row of rows) {
        const columns = Object.keys(row).filter(column => !DROPPED.has(column))
        const places = columns.map((_, index) => `$${index + 1}`)
        await manager.query(`INSERT INTO ${table} (${columns}) VALUES (${places}) ON CONFLICT DO NOTHING`, columns.map(column => row[column]))
      }
      counts[table] = rows.length
    }
    // Watch ids were copied, so new ones start after them
    await manager.query('SELECT setval(pg_get_serial_sequence(\'watches\', \'id\'), COALESCE(MAX(id), 0) + 1, false) FROM watches')
  })
  old.close()
  // SQLite's side files go with it, so the kept copy stays whole
  for (const suffix of ['', '-wal', '-shm']) {
    if (existsSync(FILE + suffix))
      renameSync(FILE + suffix, `${FILE}.imported${suffix}`)
  }
  logger.info({ msg: 'Imported the SQLite database', counts })
}
