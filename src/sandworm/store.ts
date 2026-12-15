// Sandworm sign-ins and research state, in the bot's database
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { db, transaction } from '#root/db.js'

export interface Account {
  access: string
  refresh: string
  expiresAt: number
}

// A Sandworm chat that can be asked more
export interface Thread {
  chatId: string
  url: string
  model: string
  notebookId?: string
  workspaceId?: string
}

export interface Run extends Thread {
  messageId: string
  question: string
  quick: boolean
  telegramChat: number
  statusMessage: number
  startedAt: number
  stopped?: boolean
  // The progress message is a photo, so its caption is what changes
  pictured?: boolean
  // How many times the bot has asked Sandworm to carry on after it stopped at its own limit
  rounds?: number
}

interface Client { id: string, redirectUri: string }

export function getClient(): Client | undefined {
  const row = db.prepare('SELECT value FROM settings WHERE key = \'oauth_client\'').get() as { value: string } | undefined
  return row && JSON.parse(row.value)
}

export function setClient(client: Client) {
  db.prepare('INSERT INTO settings (key, value) VALUES (\'oauth_client\', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value')
    .run(JSON.stringify(client))
}

export function getAccount(telegramId: number): Account | undefined {
  const row = db.prepare('SELECT access, refresh, expires_at FROM accounts WHERE telegram_id = ?').get(telegramId) as
    { access: string, refresh: string, expires_at: number } | undefined
  return row && { access: row.access, refresh: row.refresh, expiresAt: row.expires_at }
}

export function setAccount(telegramId: number, account: Account) {
  db.prepare(`INSERT INTO accounts (telegram_id, access, refresh, expires_at) VALUES (?, ?, ?, ?)
    ON CONFLICT (telegram_id) DO UPDATE SET access = excluded.access, refresh = excluded.refresh, expires_at = excluded.expires_at`)
    .run(telegramId, account.access, account.refresh, account.expiresAt)
}

export function deleteAccount(telegramId: number) {
  db.prepare('DELETE FROM accounts WHERE telegram_id = ?').run(telegramId)
}

export function getRun(telegramId: number): Run | undefined {
  const row = db.prepare('SELECT run FROM runs WHERE telegram_id = ?').get(telegramId) as { run: string } | undefined
  return row && JSON.parse(row.run)
}

export function setRun(telegramId: number, run: Run) {
  db.prepare('INSERT INTO runs (telegram_id, run) VALUES (?, ?) ON CONFLICT (telegram_id) DO UPDATE SET run = excluded.run')
    .run(telegramId, JSON.stringify(run))
}

export function deleteRun(telegramId: number) {
  db.prepare('DELETE FROM runs WHERE telegram_id = ?').run(telegramId)
}

export function runningIds() {
  return (db.prepare('SELECT telegram_id FROM runs').all() as { telegram_id: number }[]).map(row => row.telegram_id)
}

// Keyed by the Telegram message an answer was sent in, so a reply to it continues the same chat
export function getThread(telegramChat: number, messageId: number | undefined): Thread | undefined {
  const row = db.prepare('SELECT thread FROM threads WHERE message_key = ?').get(`${telegramChat}:${messageId}`) as { thread: string } | undefined
  return row && JSON.parse(row.thread)
}

export function setThread(telegramChat: number, messageId: number, thread: Thread) {
  db.prepare('INSERT OR REPLACE INTO threads (message_key, thread, created_at) VALUES (?, ?, ?)')
    .run(`${telegramChat}:${messageId}`, JSON.stringify(thread), Date.now())
  db.prepare('DELETE FROM threads WHERE created_at < ?').run(Date.now() - 30 * 86_400_000)
}

// The bot kept these in a JSON file before it had a database
const OLD_FILE = 'data/accounts.json'
if (existsSync(OLD_FILE)) {
  const old = JSON.parse(readFileSync(OLD_FILE, 'utf8')) as {
    client?: Client
    accounts?: Record<string, Account>
    runs?: Record<string, Run>
    threads?: Record<string, Thread>
  }
  transaction(() => {
    if (old.client)
      setClient(old.client)
    for (const [id, account] of Object.entries(old.accounts ?? {}))
      setAccount(Number(id), account)
    for (const [id, run] of Object.entries(old.runs ?? {}))
      setRun(Number(id), run)
    for (const [key, thread] of Object.entries(old.threads ?? {})) {
      const [chat, message] = key.split(':').map(Number)
      setThread(chat, message, thread)
    }
  })
  rmSync(OLD_FILE)
}
