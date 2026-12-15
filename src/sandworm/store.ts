// Sandworm sign-ins and research state, in the bot's database
import type { SignedInVia } from '#root/db/entities.js'
import { Account as AccountRow, RunRow, Setting, ThreadRow } from '#root/db/entities.js'
import { db } from '#root/db/index.js'
import { LessThan } from 'typeorm'

export interface Account {
  access: string
  refresh: string
  expiresAt: number
  via: SignedInVia
}

// A Sandworm chat that can be asked more
export interface Thread {
  chatId: string
  url: string
  model: string
  // A quick answer's chat, asked more as a quick answer. Threads saved before this was kept don't have it.
  quick?: boolean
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
  // The message with the live log, when the person asked for one
  logMessage?: number
}

interface Client { id: string, redirectUri: string }

const CLIENT_KEY = 'oauth_client'
const THREAD_DAYS = 30

const messageKey = (telegramChat: number, messageId: number | undefined) => `${telegramChat}:${messageId}`

export async function getClient() {
  const row = await db.getRepository(Setting).findOneBy({ key: CLIENT_KEY })
  return row?.value as Client | undefined
}

export async function setClient(client: Client) {
  await db.getRepository(Setting).upsert({ key: CLIENT_KEY, value: client }, ['key'])
}

export async function getAccount(telegramId: number): Promise<Account | undefined> {
  const row = await db.getRepository(AccountRow).findOneBy({ telegramId })
  return row ? { access: row.access, refresh: row.refresh, expiresAt: row.expiresAt, via: row.via } : undefined
}

export async function setAccount(telegramId: number, account: Account) {
  await db.getRepository(AccountRow).upsert({ telegramId, ...account }, ['telegramId'])
}

export async function deleteAccount(telegramId: number) {
  await db.getRepository(AccountRow).delete({ telegramId })
}

export async function getRun(telegramId: number) {
  return (await db.getRepository(RunRow).findOneBy({ telegramId }))?.run
}

export async function setRun(telegramId: number, run: Run) {
  await db.getRepository(RunRow).upsert({ telegramId, run }, ['telegramId'])
}

export async function deleteRun(telegramId: number) {
  await db.getRepository(RunRow).delete({ telegramId })
}

export async function runningIds() {
  return (await db.getRepository(RunRow).find({ select: { telegramId: true } })).map(row => row.telegramId)
}

// Keyed by the Telegram message an answer was sent in, so a reply to it continues the same chat
export async function getThread(telegramChat: number, messageId: number | undefined) {
  return (await db.getRepository(ThreadRow).findOneBy({ messageKey: messageKey(telegramChat, messageId) }))?.thread
}

export async function setThread(telegramChat: number, messageId: number, thread: Thread) {
  const threads = db.getRepository(ThreadRow)
  await threads.upsert({ messageKey: messageKey(telegramChat, messageId), thread, createdAt: Date.now() }, ['messageKey'])
  await threads.delete({ createdAt: LessThan(Date.now() - THREAD_DAYS * 86_400_000) })
}
