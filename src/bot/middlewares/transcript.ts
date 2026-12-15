// Every message of a private chat goes into the person's conversation, so the chat agent knows what they saw and did:
// what they write and press, and what the bot sends, edits and deletes. The chat agent's own answers Mastra keeps itself.
import type { Context } from '#root/bot/context.js'
import type { NextFunction, Transformer } from 'grammy'
import { AsyncLocalStorage } from 'node:async_hooks'
import { dropMessage, keepMessage, rewriteMessage } from '#root/agent/memory.js'
import { plain } from '#root/bot/helpers/format.js'
import { logger } from '#root/logger.js'

interface Button { text: string, url?: string, callback_data?: string }
interface Payload {
  chat_id?: number | string
  message_id?: number
  message_ids?: number[]
  text?: string
  caption?: string
  reply_markup?: { inline_keyboard?: Button[][] }
}

const SENT = new Set(['sendMessage', 'sendPhoto', 'sendDocument', 'sendVideo', 'sendAnimation'])
const EDITED = new Set(['editMessageText', 'editMessageCaption'])
const DELETED = new Set(['deleteMessage', 'deleteMessages'])

// What is sent inside this is not kept: the chat agent's work, which Mastra keeps itself
const unkept = new AsyncLocalStorage<true>()
export const withoutKeeping = <T>(work: () => Promise<T>) => unkept.run(true, work)

const keptId = (chat: number, message: number) => `telegram-${chat}-${message}`

// The id a person's message or button press is kept under, so the chat agent saves it under the same one, not twice
export function incomingId(ctx: Context) {
  if (ctx.message)
    return keptId(ctx.chat!.id, ctx.message.message_id)
  return ctx.callbackQuery ? `telegram-press-${ctx.callbackQuery.id}` : undefined
}

function pressed(ctx: Context) {
  const query = ctx.callbackQuery
  const buttons: Button[] = query?.message?.reply_markup?.inline_keyboard.flat() ?? []
  const button = buttons.find(one => one.callback_data === query?.data)
  return button ? `Pressed "${button.text}"` : undefined
}

// Keeping a message must never stop it being sent or handled
const unkeepable = (error: unknown) => logger.debug({ error }, 'A message could not be kept')

export async function keepIncoming(ctx: Context, next: NextFunction) {
  const id = incomingId(ctx)
  const text = ctx.message?.text ?? ctx.message?.caption ?? pressed(ctx)
  if (ctx.chat?.type === 'private' && id && text)
    await keepMessage(ctx.chat.id, id, 'user', text).catch(unkeepable)
  await next()
}

// A message's text, with the links on its buttons, which are often where its report is
function said({ text, caption, reply_markup }: Payload) {
  const shown = text ?? caption
  if (!shown)
    return undefined
  const links = (reply_markup?.inline_keyboard?.flat() ?? []).filter(button => button.url).map(button => `${button.text}: ${button.url}`)
  return [plain(shown), ...links].join('\n')
}

async function keepOne(method: string, chat: number, payload: Payload, result: unknown) {
  const text = said(payload)
  const sentId = (result as { message_id?: number }).message_id
  if (SENT.has(method) && text && sentId)
    await keepMessage(chat, keptId(chat, sentId), 'assistant', text)
  if (EDITED.has(method) && text && payload.message_id)
    await rewriteMessage(keptId(chat, payload.message_id), text)
  if (DELETED.has(method)) {
    const ids = payload.message_ids ?? (payload.message_id ? [payload.message_id] : [])
    await Promise.all(ids.map(id => dropMessage(keptId(chat, id))))
  }
}

// A private chat's id is the person's
export const keepOutgoing: Transformer = async (send, method, payload, signal) => {
  const result = await send(method, payload, signal)
  const chat = (payload as Payload).chat_id
  if (result.ok && typeof chat === 'number' && chat > 0 && !unkept.getStore())
    await keepOne(method, chat, payload as Payload, result.result).catch(unkeepable)
  return result
}
