// The conversation with each person: every message in the chat, theirs and the bot's, kept by Mastra in the bot's own
// Postgres. Observational Memory compacts it by itself: once the newest messages pass 30K tokens, the chat model rewrites
// the oldest as short dated notes, and condenses the notes when they grow long. Nothing is cut off unread.
import type { MastraDBMessage } from '@mastra/core/agent/message-list'
import { modelFor } from '#root/agent/model.js'
import { config } from '#root/config.js'
import { Memory } from '@mastra/memory'
import { PostgresStore } from '@mastra/pg'

const storage = new PostgresStore({ id: 'conversations', connectionString: config.databaseUrl })

// Writes from outside an answer need no model
const kept = new Memory({ storage })

// Makes Mastra's tables, once, at start
export const openMemory = () => storage.init()
export const closeMemory = () => storage.close()

// One conversation for each person
export function conversationOf(telegramId: number) {
  const id = `telegram-${telegramId}`
  return { thread: id, resource: id }
}

// What an answer reads and adds to, compacted on the person's key, so the bot pays for it as for the answer
export function memoryFor(apiKey: string) {
  return new Memory({ storage, options: { observationalMemory: { model: modelFor(config.chatModel, apiKey) } } })
}

const textOf = (text: string): MastraDBMessage['content'] => ({ format: 2, parts: [{ type: 'text', text }] })

async function openThread(telegramId: number) {
  const { thread, resource } = conversationOf(telegramId)
  if (await kept.getThreadById({ threadId: thread }))
    return
  const now = new Date()
  await kept.saveThread({ thread: { id: thread, resourceId: resource, title: 'Telegram', createdAt: now, updatedAt: now } })
}

// A message seen in the chat. Saved again under the same id, it replaces the first.
export async function keepMessage(telegramId: number, id: string, role: 'user' | 'assistant', text: string) {
  await openThread(telegramId)
  const { thread, resource } = conversationOf(telegramId)
  await kept.saveMessages({ messages: [{ id, threadId: thread, resourceId: resource, role, createdAt: new Date(), content: textOf(text) }] })
}

// An edited message replaces what it said; it keeps its place in the conversation
export async function rewriteMessage(id: string, text: string) {
  await kept.updateMessages({ messages: [{ id, content: textOf(text) }] })
}

export async function dropMessage(id: string) {
  await kept.deleteMessages([id])
}

export async function forgetConversation(telegramId: number) {
  await kept.deleteThread(conversationOf(telegramId).thread)
}
