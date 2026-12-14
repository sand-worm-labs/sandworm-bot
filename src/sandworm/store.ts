// What must survive a restart: who is signed in, and the research that is running. The file holds account access: it stays out of git.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

interface Account {
  access: string
  refresh: string
  expiresAt: number
}

// A Sandworm chat that can be asked more
export interface Thread {
  chatId: string
  url: string
  model: string
}

export interface Run extends Thread {
  messageId: string
  question: string
  quick: boolean
  telegramChat: number
  statusMessage: number
  startedAt: number
  stopped?: boolean
}

interface Store {
  client?: { id: string, redirectUri: string }
  accounts: Record<string, Account | undefined>
  runs: Record<string, Run | undefined>
  // Keyed by the Telegram answer message, so a reply to it continues the same chat
  threads: Record<string, Thread | undefined>
}

const FILE = 'data/accounts.json'

function load(): Partial<Store> {
  try {
    return JSON.parse(readFileSync(FILE, 'utf8')) as Partial<Store>
  }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
      throw error
    return {}
  }
}

export const store: Store = { accounts: {}, runs: {}, threads: {}, ...load() }

export function save() {
  for (const key of Object.keys(store.threads).slice(0, -200))
    delete store.threads[key]
  mkdirSync('data', { recursive: true })
  writeFileSync(FILE, JSON.stringify(store), { mode: 0o600 })
}
