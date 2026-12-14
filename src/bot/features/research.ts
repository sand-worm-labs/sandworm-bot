import type { Context } from '#root/bot/context.js'
import type { Job, Outcome } from '#root/sandworm/research.js'
import type { Run } from '#root/sandworm/store.js'
import type { Api } from 'grammy'
import { randomBytes } from 'node:crypto'
import { answer, check } from '#root/bot/features/check.js'
import { showAccount } from '#root/bot/features/login.js'
import { duration, escape, toHtml } from '#root/bot/format.js'
import { logHandle } from '#root/bot/helpers/logging.js'
import { i18n } from '#root/bot/i18n.js'
import { logger } from '#root/logger.js'
import { accessToken } from '#root/sandworm/auth.js'
import { askMore, follow, startResearch, stopResearch } from '#root/sandworm/research.js'
import { deleteRun, getRun, getThread, runningIds, setRun, setThread } from '#root/sandworm/store.js'
import { Composer, InlineKeyboard } from 'grammy'

function t(key: string, values?: Record<string, string>) {
  return i18n.t('en', key, values)
}
const stopButton = () => new InlineKeyboard().text('🛑 Stop', 'stop')
// Questions waiting for a button press
const offered = new Map<string, string>()
// Stops listening when the bot shuts down. The research itself carries on and is picked up at the next start.
const closing = new AbortController()

// A question a button can start later: research:quick:<id>
export function rememberQuestion(question: string) {
  const id = randomBytes(6).toString('hex')
  offered.set(id, question)
  return id
}

export function offerResearch(ctx: Context, question: string) {
  const id = rememberQuestion(question)
  const keyboard = new InlineKeyboard()
    .text('⚡ Quick answer', `research:quick:${id}`)
    .text('🔬 Deep research', `research:deep:${id}`)
    .row()
  // Three or four words may still be a token's name
  if (!question.includes('?') && question.split(' ').length <= 4)
    keyboard.text('🛡 It is a token name', `research:token:${id}`).row()
  keyboard.text('Cancel', `research:cancel:${id}`)
  return ctx.reply(t('research-offer', { question: escape(question) }), { reply_markup: keyboard })
}

async function deliver(api: Api, run: Run, outcome: Outcome) {
  const stopped = run.stopped || outcome.stopped
  const state = stopped ? 'research-stopped' : outcome.failed ? 'research-unfinished' : 'research-done'
  const keyboard = new InlineKeyboard().url('📓 Open notebook', run.url)
  const thread = { chatId: run.chatId, url: run.url, model: run.model }
  const questions = outcome.questions?.map((question, index) => `${index + 1}. ${question}`).join('\n')
  const body = [outcome.failed, outcome.answer, questions].filter(Boolean).join('\n\n')
  // Stopped with nothing to say: the progress message is all there is
  const quiet = stopped && !body
  await api.editMessageText(run.telegramChat, run.statusMessage, t(state, { time: duration(run.startedAt) }), quiet ? { reply_markup: keyboard } : {})
  if (quiet) {
    setThread(run.telegramChat, run.statusMessage, thread)
    return
  }
  const text = body || t('research-no-answer')
  const send = (html: string) => api.sendMessage(run.telegramChat, `${html}\n\n${t('research-reply')}`.trim(), { reply_markup: keyboard })
  // Markdown Telegram cannot read is sent as it is
  const sent = await send(toHtml(text)).catch(() => send(escape(text.slice(0, 3000))))
  setThread(run.telegramChat, sent.message_id, thread)
}

// Runs beside the updates, never inside one: the chat has to stay free for Stop
async function watch(api: Api, telegramId: number) {
  const run = getRun(telegramId)
  if (!run)
    return
  let step = 'Reading your question'
  let shown = Promise.resolve()
  const timer = setInterval(() => {
    const values = { icon: run.quick ? '⚡' : '🔬', time: duration(run.startedAt), question: escape(run.question), step }
    shown = Promise.all([
      api.sendChatAction(run.telegramChat, 'typing'),
      api.editMessageText(run.telegramChat, run.statusMessage, t('research-running', values), { reply_markup: stopButton() }),
    ]).then(() => {}, error => logger.debug(error))
  }, 4000)
  try {
    const outcome = await follow(telegramId, run, next => (step = next), closing.signal)
    clearInterval(timer)
    await shown
    // Stop is saved by another update, so read it again
    await deliver(api, getRun(telegramId) ?? run, outcome)
  }
  catch (error) {
    if (closing.signal.aborted)
      return
    logger.error(error)
  }
  finally {
    clearInterval(timer)
  }
  deleteRun(telegramId)
}

// Starts a job and hands it to the watcher. A card that offered it becomes its progress message.
async function begin(ctx: Context, question: string, quick: boolean, start: (token: string) => Promise<Job>, card?: number) {
  const telegramId = ctx.from!.id
  const chat = ctx.chat!.id
  if (getRun(telegramId))
    return ctx.reply(t('research-busy'), { reply_markup: stopButton() })
  const token = await accessToken(telegramId)
  // The card stays, so it can be pressed again after signing in
  if (!token)
    return showAccount(ctx, telegramId)

  const statusMessage = card ?? (await ctx.reply(t('research-starting'))).message_id
  if (card)
    await ctx.api.editMessageText(chat, card, t('research-starting'))
  try {
    const job = await start(token)
    setRun(telegramId, { ...job, question, quick, telegramChat: chat, statusMessage, startedAt: Date.now() })
  }
  catch (error) {
    ctx.logger.error(error)
    return ctx.api.editMessageText(chat, statusMessage, t('research-failed'))
  }
  void watch(ctx.api, telegramId)
}

function research(ctx: Context, question: string, quick: boolean, card?: number) {
  return begin(ctx, question, quick, token => startResearch(token, question, quick), card)
}

async function stop(ctx: Context) {
  const run = getRun(ctx.from!.id)
  const token = await accessToken(ctx.from!.id)
  if (!run || !token)
    return ctx.reply(t('research-none'))
  setRun(ctx.from!.id, { ...run, stopped: true })
  await stopResearch(token, run.chatId)
  return ctx.reply(t('research-stopping'))
}

export function askForQuestion(ctx: Context) {
  ctx.session.asking = 'research'
  return ctx.reply(t('research-ask'))
}

export function resumeResearch(api: Api) {
  for (const telegramId of runningIds())
    void watch(api, telegramId)
}

export function pauseResearch() {
  closing.abort()
}

const composer = new Composer<Context>()

const feature = composer.chatType('private')

for (const [command, quick] of [['ask', true], ['research', false]] as const) {
  feature.command(command, logHandle(`command-${command}`), ctx =>
    ctx.match ? research(ctx, ctx.match.trim(), quick) : askForQuestion(ctx))
}

feature.command('stop', logHandle('command-stop'), stop)

feature.callbackQuery('stop', logHandle('stop'), async (ctx) => {
  await ctx.answerCallbackQuery()
  return stop(ctx)
})

feature.callbackQuery(/^research:(quick|deep|token|cancel):(\w+)$/, logHandle('research'), async (ctx) => {
  const [, choice, id] = ctx.match as RegExpMatchArray
  await ctx.answerCallbackQuery()
  const question = offered.get(id)
  if (choice === 'cancel')
    return ctx.editMessageText(t('research-cancelled'))
  if (!question)
    return ctx.editMessageText(t('research-expired'))
  if (choice === 'token')
    return answer(ctx, () => check(ctx, question))
  return research(ctx, question, choice === 'quick', ctx.callbackQuery.message?.message_id)
})

// A reply to an answer asks more in the same Sandworm chat
feature.on('message:text', (ctx, next) => {
  const thread = getThread(ctx.chat.id, ctx.msg.reply_to_message?.message_id)
  if (!thread || ctx.msg.text.startsWith('/'))
    return next()
  return begin(ctx, ctx.msg.text, thread.model === ctx.config.quickModel, token => askMore(token, thread, ctx.msg.text))
})

export { composer as researchFeature }
