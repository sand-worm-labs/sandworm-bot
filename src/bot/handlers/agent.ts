import type { Answer, Said } from '#root/agent/agent.js'
// A typed message answered by the chat agent, with buttons for what it offered. It runs beside the update, so a long
// answer doesn't hold up the person's button presses.
import type { Context } from '#root/bot/context.js'
import type { Api } from 'grammy'
import { randomBytes, randomUUID } from 'node:crypto'
import { answer } from '#root/agent/agent.js'
import { isOutOfCredit } from '#root/agent/credit.js'
import { isAgentOn } from '#root/agent/keys.js'
import { forgetConversation } from '#root/agent/memory.js'
import { AGENT_TIMEOUT_MS } from '#root/agent/constants/limits.js'
import { agentReplyData } from '#root/bot/callback-data/agent.js'
import { watchTokenData } from '#root/bot/callback-data/alerts.js'
import { checkTokenData } from '#root/bot/callback-data/check.js'
import { offerResearch } from '#root/bot/handlers/research.js'
import { escape, toHtml } from '#root/bot/helpers/format.js'
import { translate as t } from '#root/bot/i18n.js'
import { researchButton } from '#root/bot/keyboards/research.js'
import { incomingId, withoutKeeping } from '#root/bot/middlewares/transcript.js'
import { config } from '#root/config.js'
import { logger } from '#root/logger.js'
import { InlineKeyboard } from 'grammy'

// Telegram's "typing…" lasts five seconds, so it is sent again until the answer is in
const TYPING_EVERY_MS = 4000

// One answer at a time for each person
const working = new Set<number>()

// Replies offered as buttons, kept until pressed
const offered = new Map<string, string>()

function offer(text: string) {
  const id = randomBytes(6).toString('hex')
  offered.set(id, text)
  return agentReplyData.pack({ said: id })
}

export const offeredReply = (id: string) => offered.get(id)

function keyboardFor({ extras }: Answer) {
  const keyboard = new InlineKeyboard()
  for (const said of extras.suggestions)
    keyboard.text(said, offer(said)).row()
  for (const { network, address, symbol } of extras.tokens) {
    keyboard
      .text(`🛡 ${symbol}`, checkTokenData.pack({ network, address }))
      .text(`🔔 Alert me on ${symbol}`, watchTokenData.pack({ network, address }))
      .row()
  }
  if (extras.deepResearch)
    keyboard.text(t('agent-deep-research'), researchButton(extras.deepResearch, false))
  return keyboard
}

async function send(api: Api, chat: number, answered: Answer) {
  const options = { reply_markup: keyboardFor(answered), link_preview_options: { is_disabled: true } }
  // Markdown Telegram cannot read is sent as it is
  await api.sendMessage(chat, toHtml(answered.text), options)
    .catch(() => api.sendMessage(chat, escape(answered.text.slice(0, 3000)), options))
}

// An instant note says it is on it, turns into the research line if research starts, and goes when the answer is in
async function work(api: Api, telegramId: number, chat: number, said: Said) {
  const signal = AbortSignal.timeout(AGENT_TIMEOUT_MS)
  const typing = setInterval(() => api.sendChatAction(chat, 'typing').catch(() => {}), TYPING_EVERY_MS)
  const note = api.sendMessage(chat, t('agent-working')).then(sent => sent.message_id, () => undefined)
  const onResearch = () => {
    void note.then(async (id) => {
      if (id)
        await api.editMessageText(chat, id, t('agent-researching')).catch(() => {})
    })
  }
  try {
    await send(api, chat, await answer(telegramId, said, onResearch, signal))
  }
  catch (error) {
    if (isOutOfCredit(error)) {
      const discord = new InlineKeyboard().url(t('agent-discord'), config.discordUrl)
      await api.sendMessage(chat, t('agent-out-of-credit'), { reply_markup: discord })
      return
    }
    if (signal.aborted)
      await api.sendMessage(chat, t('agent-timeout'))
    else {
      logger.error({ error, telegramId }, 'Agent answer failed')
      await api.sendMessage(chat, t('agent-failed'))
    }
  }
  finally {
    clearInterval(typing)
    const id = await note
    if (id)
      await api.deleteMessage(chat, id).catch(() => {})
  }
}

export async function askAgent(ctx: Context, text: string) {
  const telegramId = ctx.from!.id
  if (working.has(telegramId))
    return ctx.reply(t('agent-busy'))
  working.add(telegramId)
  // Mastra keeps the answer with the person's message, so the bot's recorder leaves this work alone
  const said = { id: incomingId(ctx) ?? randomUUID(), text }
  void withoutKeeping(() => work(ctx.api, telegramId, ctx.chat!.id, said))
    .catch(error => logger.error(error))
    .finally(() => working.delete(telegramId))
}

export async function newConversation(ctx: Context) {
  await forgetConversation(ctx.from!.id)
  return ctx.reply(t('agent-reset'))
}

// A typed question: the chat agent when it can run, else the offer to research it on Sandworm
export function askOrOffer(ctx: Context, text: string) {
  return isAgentOn() ? askAgent(ctx, text) : offerResearch(ctx, text)
}
