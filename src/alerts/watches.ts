// Watches in the database: a token or a wallet one person wants to hear about
import type { RuleKey, Rules } from '#root/alerts/rules.js'
import { db } from '#root/db.js'

export interface Fired { at: number, size: number }

export interface Watch {
  id: number
  telegramId: number
  kind: 'token' | 'wallet'
  network: string
  address: string
  label: string
  pool: string | null
  rules: Rules
  fired: Partial<Record<RuleKey, Fired>>
  cursor: string | null
  mutedUntil: number
  createdAt: number
}

interface Row {
  id: number
  telegram_id: number
  kind: 'token' | 'wallet'
  network: string
  address: string
  label: string
  pool: string | null
  rules: string
  fired: string
  cursor: string | null
  muted_until: number
  created_at: number
}

function read(row: Row): Watch {
  return {
    id: row.id,
    telegramId: row.telegram_id,
    kind: row.kind,
    network: row.network,
    address: row.address,
    label: row.label,
    pool: row.pool,
    rules: JSON.parse(row.rules),
    fired: JSON.parse(row.fired),
    cursor: row.cursor,
    mutedUntil: row.muted_until,
    createdAt: row.created_at,
  }
}

export function watchesOf(telegramId: number) {
  return (db.prepare('SELECT * FROM watches WHERE telegram_id = ? ORDER BY created_at').all(telegramId) as unknown as Row[]).map(read)
}

export function getWatch(id: number, telegramId: number) {
  const row = db.prepare('SELECT * FROM watches WHERE id = ? AND telegram_id = ?').get(id, telegramId) as Row | undefined
  return row && read(row)
}

export function findWatch(telegramId: number, kind: Watch['kind'], network: string, address: string) {
  const row = db.prepare('SELECT * FROM watches WHERE telegram_id = ? AND kind = ? AND network = ? AND address = ?')
    .get(telegramId, kind, network, address) as Row | undefined
  return row && read(row)
}

// Watches whose owner can still be reached
export function activeWatches(kind: Watch['kind']) {
  return (db.prepare(`SELECT watches.* FROM watches LEFT JOIN users ON users.telegram_id = watches.telegram_id
    WHERE kind = ? AND COALESCE(users.blocked, 0) = 0`).all(kind) as unknown as Row[]).map(read)
}

export function saveWatch(watch: Omit<Watch, 'id' | 'fired' | 'mutedUntil' | 'createdAt'>) {
  db.prepare(`INSERT INTO watches (telegram_id, kind, network, address, label, pool, rules, cursor, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (telegram_id, kind, network, address) DO UPDATE SET rules = excluded.rules, label = excluded.label, pool = COALESCE(excluded.pool, pool)`)
    .run(watch.telegramId, watch.kind, watch.network, watch.address, watch.label, watch.pool, JSON.stringify(watch.rules), watch.cursor, Date.now())
}

export function countWatches(telegramId: number, kind: Watch['kind']) {
  return (db.prepare('SELECT COUNT(*) AS count FROM watches WHERE telegram_id = ? AND kind = ?').get(telegramId, kind) as { count: number }).count
}

export function removeWatch(id: number, telegramId: number) {
  db.prepare('DELETE FROM watches WHERE id = ? AND telegram_id = ?').run(id, telegramId)
}

export function muteWatch(id: number, telegramId: number, until: number) {
  db.prepare('UPDATE watches SET muted_until = ? WHERE id = ? AND telegram_id = ?').run(until, id, telegramId)
}

export function setFired(id: number, fired: Watch['fired']) {
  db.prepare('UPDATE watches SET fired = ? WHERE id = ?').run(JSON.stringify(fired), id)
}

export function setCursor(id: number, cursor: string) {
  db.prepare('UPDATE watches SET cursor = ? WHERE id = ?').run(cursor, id)
}

export function setPool(network: string, address: string, pool: string) {
  db.prepare('UPDATE watches SET pool = ? WHERE kind = \'token\' AND network = ? AND address = ?').run(pool, network, address)
}
