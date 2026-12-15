import type { Context } from '#root/bot/context.js'
import type { Workspace } from '#root/notebooks/api.js'
import type { Activity, Job, Outcome } from '#root/sandworm/research.js'
import type { Run, Thread } from '#root/sandworm/store.js'
import type { Api } from 'grammy'
import { randomBytes } from 'node:crypto'
import { answer, check } from '#root/bot/features/check.js'
import { showAccount } from '#root/bot/features/login.js'
import { clock, duration, escape, toHtml } from '#root/bot/format.js'
import { logHandle } from '#root/bot/helpers/logging.js'
import { i18n } from '#root/bot/i18n.js'
import { sendWithPicture } from '#root/bot/photo.js'
import { Progress } from '#root/bot/progress.js'
import { tryImage } from '#root/images/render.js'
import { findingPicture, RESEARCH_STEPS, workingPicture } from '#root/images/research.js'
import { logger } from '#root/logger.js'
import { chosenWorkspace, results, shareLink } from '#root/notebooks/api.js'
import { accessToken } from '#root/sandworm/auth.js'
import { askMore, CARRY_ON, continuedElsewhere, cutShort, follow, highlights, MAX_QUESTION, startResearch, stopResearch } from '#root/sandworm/research.js'
import { deleteRun, getRun, getThread, runningIds, setRun, setThread } from '#root/sandworm/store.js'
import { getUser, timeZoneOf, updateUser } from '#root/users.js'
import { Composer, InlineKeyboard, InputFile } from 'grammy'

function t(key: string, values?: Record<string, string>) {
  return i18n.t('en', key, values)
}
const stopButton = () => new InlineKeyboard().text('🛑 Stop', 'stop')
// How many times Sandworm is asked to carry on after stopping at its limit
const MAX_ROUNDS = { quick: 1, deep: 4 }
// While it runs: the notebook being built, Stop, and the live log switch
function runningKeyboard(run: Run, live: boolean) {
  return new InlineKeyboard().url('👀 Watch it live', run.url).text('🛑 Stop', 'stop').row().text(live ? '📜 Live updates: on' : '📜 Live updates: off', 'live')
}
// Questions waiting for a button press
const offered = new Map<string, string>()
// Stops listening when the bot shuts down. The research itself carries on and is picked up at the next start.
const closing = new AbortController()

function rememberQuestion(question: string) {
  const id = randomBytes(6).toString('hex')
  offered.set(id, question)
  return id
}

// A button on any message (an alert, a wallet) that starts research on this question in a new message
export function researchButton(question: string, quick: boolean) {
  return `ask:${quick ? 'quick' : 'deep'}:${rememberQuestion(question)}`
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

// The progress message, whether it is text or a photo's caption
function updateStatus(api: Api, run: Run, text: string, keyboard?: InlineKeyboard) {
  return run.pictured
    ? api.editMessageCaption(run.telegramChat, run.statusMessage, { caption: text, reply_markup: keyboard })
    : api.editMessageText(run.telegramChat, run.statusMessage, text, { reply_markup: keyboard })
}

// The finding as a picture, and a link anyone can read
async function report(telegramId: number, run: Run, found: ReturnType<typeof highlights>) {
  const token = await accessToken(telegramId)
  const ready = token && run.notebookId && run.workspaceId
  // Shared on its own only when every cell ran cleanly: a failed or unrun cell would go out broken
  const clean = ready && await results(token, run.workspaceId!, run.notebookId!)
    .then(report => report.cells.length > 0 && report.cells.every(cell => cell.state === 'success'))
    .catch(() => false)
  const link = clean ? await shareLink(token, run.notebookId!, run.workspaceId!).catch(() => null) : null
  const picture = await tryImage(() => findingPicture({ ...found, question: run.question, done: `Done in ${duration(run.startedAt)}` }))
  return { link, picture }
}

// The answer comes as a new message, so Telegram alerts the person even with the chat closed
async function deliver(api: Api, telegramId: number, run: Run, outcome: Outcome) {
  const stopped = run.stopped || outcome.stopped
  const state = stopped ? 'research-stopped' : outcome.failed ? 'research-unfinished' : 'research-done'
  const thread: Thread = { chatId: run.chatId, url: run.url, model: run.model, notebookId: run.notebookId, workspaceId: run.workspaceId }
  const found = highlights(outcome.answer)
  const questions = outcome.questions?.map((question, index) => `${index + 1}. ${question}`).join('\n')
  const body = [outcome.failed, found.text, questions].filter(Boolean).join('\n\n')
  // Stopped with nothing to say: the progress message is all there is
  const quiet = stopped && !body
  const editable = new InlineKeyboard().url('✏️ Open notebook', run.url)
  await updateStatus(api, run, t(state, { time: duration(run.startedAt) }), editable).catch(error => logger.debug(error))
  if (quiet) {
    await setThread(run.telegramChat, run.statusMessage, thread)
    return
  }
  const finished = !run.quick && !stopped && !outcome.failed && !cutShort(outcome) && Boolean(found.text)
  const { link, picture } = finished ? await report(telegramId, run, found) : { link: null, picture: null }
  const keyboard = new InlineKeyboard()
  if (link)
    keyboard.url('📖 Read the report', link)
  keyboard.url('✏️ Open editable', run.url)
  const heading = finished ? `${t('research-ready')}\n<i>${escape(run.question)}</i>\n\n` : ''
  const text = body || t('research-no-answer')
  const send = (html: string) => sendWithPicture(api, run.telegramChat, picture, `${heading}${html}\n\n${t('research-reply')}`, { reply_markup: keyboard })
  // Markdown Telegram cannot read is sent as it is
  const sent = await send(toHtml(text)).catch(() => send(escape(text.slice(0, 3000))))
  await setThread(run.telegramChat, sent.message_id, thread)
}

// The live log, written once and then kept up to date in place
async function showLog(api: Api, telegramId: number, run: Run, progress: Progress) {
  const text = progress.log(run.question)
  if (run.logMessage) {
    await api.editMessageText(run.telegramChat, run.logMessage, text)
    return
  }
  const sent = await api.sendMessage(run.telegramChat, text)
  await setRun(telegramId, { ...run, logMessage: sent.message_id })
}

// Runs beside the updates, never inside one: the chat has to stay free for Stop
async function watch(api: Api, telegramId: number) {
  let run = await getRun(telegramId)
  if (!run)
    return
  const progress = new Progress(await timeZoneOf(telegramId))
  const tell = (text: string) => api.sendMessage(run!.telegramChat, text, { reply_markup: runningKeyboard(run!, false) })
  let ticks = 0
  // Every 4 seconds: the line under the picture and the live log; every 20, the notebook's cells, for failures and slow steps
  const tick = async () => {
    run = await getRun(telegramId) ?? run!
    const { liveUpdates } = await getUser(telegramId)
    if (ticks++ % 5 === 0 && run.notebookId && run.workspaceId) {
      const token = await accessToken(telegramId)
      const report = token ? await results(token, run.workspaceId, run.notebookId).catch(() => null) : null
      for (const notice of report ? progress.cells(report.cells) : [])
        await tell(notice.text)
    }
    const values = { icon: run.quick ? '⚡' : '🔬', time: duration(run.startedAt), question: escape(run.question), step: progress.status() }
    const text = run.quick ? t('research-running', values) : `${t('research-running', values)}\n\n${t('research-alert-note')}`
    await Promise.all([
      api.sendChatAction(run.telegramChat, 'typing'),
      updateStatus(api, run, text, runningKeyboard(run, liveUpdates)),
      liveUpdates && progress.changed ? showLog(api, telegramId, run, progress) : null,
    ].map(job => Promise.resolve(job).catch(error => logger.debug(error))))
  }
  let shown = Promise.resolve()
  const timer = setInterval(() => (shown = shown.then(tick, tick)), 4000)
  const onActivity = (activity: Activity) => progress.activity(activity)
  try {
    let outcome = await follow(telegramId, run, onActivity, closing.signal)
    // Sandworm caps each request; a report usually needs a few. The bot asks it to carry on, as a person would, and says so.
    const most = MAX_ROUNDS[run.quick ? 'quick' : 'deep']
    for (let current = await getRun(telegramId) ?? run; cutShort(outcome) && !current.stopped;) {
      if ((current.rounds ?? 0) >= most) {
        outcome = { ...outcome, failed: t('research-out-of-rounds') }
        break
      }
      const token = await accessToken(telegramId)
      if (!token)
        break
      const job = await askMore(token, current, CARRY_ON)
      current = { ...current, messageId: job.messageId, rounds: (current.rounds ?? 0) + 1 }
      await setRun(telegramId, current)
      progress.round(current.rounds! + 1, most + 1)
      await tell(t('research-carrying-on', { round: String(current.rounds! + 1), of: String(most + 1) })).catch(error => logger.debug(error))
      outcome = await follow(telegramId, current, onActivity, closing.signal)
      current = await getRun(telegramId) ?? current
    }
    // An empty answer usually means a message typed in Sandworm took the run over
    const latest = await getRun(telegramId) ?? run
    const token = !outcome.answer && !outcome.stopped ? await accessToken(telegramId) : null
    if (token && await continuedElsewhere(token, latest).catch(() => false))
      outcome = { ...outcome, failed: t('research-taken-over') }
    clearInterval(timer)
    await shown
    // Stop is saved by another update, so read it again
    await deliver(api, telegramId, await getRun(telegramId) ?? run, outcome)
  }
  catch (error) {
    if (closing.signal.aborted)
      return
    logger.error(error)
    // Never leave "Running" on screen with nobody watching
    clearInterval(timer)
    const latest = await getRun(telegramId) ?? run
    await deliver(api, telegramId, latest, { answer: '', failed: t('research-lost') }).catch(more => logger.error(more))
  }
  finally {
    clearInterval(timer)
  }
  await deleteRun(telegramId)
}

// Starts a job and hands it to the watcher. A card that offered it becomes its progress message.
async function begin(ctx: Context, question: string, quick: boolean, start: (token: string, workspace: Workspace) => Promise<Job>, card?: number) {
  const telegramId = ctx.from!.id
  const chat = ctx.chat!.id
  if (await getRun(telegramId))
    return ctx.reply(t('research-busy'), { reply_markup: stopButton() })
  if (question.length > MAX_QUESTION)
    return ctx.reply(t('research-too-long', { limit: String(MAX_QUESTION) }))
  const token = await accessToken(telegramId)
  // The card stays, so it can be pressed again after signing in
  if (!token)
    return showAccount(ctx, telegramId)

  const statusMessage = card ?? (await ctx.reply(t('research-starting'))).message_id
  if (card)
    await ctx.api.editMessageText(chat, card, t('research-starting'))
  let job: Job
  try {
    job = await start(token, (await chosenWorkspace(token, telegramId)).workspace)
  }
  catch (error) {
    ctx.logger.error(error)
    return ctx.api.editMessageText(chat, statusMessage, t('research-failed'))
  }
  const run = { ...job, question, quick, telegramChat: chat, statusMessage, startedAt: Date.now() }
  await setRun(telegramId, quick ? run : await openingPicture(ctx, run))
  void watch(ctx.api, telegramId)
}

// The start of deep research: the question, its steps, a promise of a message when it ends, and a way to watch
async function openingPicture(ctx: Context, run: Run): Promise<Run> {
  const started = `Started ${clock(run.startedAt, await timeZoneOf(ctx.from!.id))}`
  const picture = await tryImage(() => workingPicture({ label: 'Deep research', title: run.question, started, steps: RESEARCH_STEPS }))
  if (!picture)
    return run
  const caption = `${t('research-starting')}\n\n${t('research-alert-note')}`
  const sent = await ctx.api.sendPhoto(run.telegramChat, new InputFile(picture, 'sandworm.png'), { caption, reply_markup: runningKeyboard(run, (await getUser(ctx.from!.id)).liveUpdates) })
  await ctx.api.deleteMessage(run.telegramChat, run.statusMessage).catch(() => {})
  return { ...run, statusMessage: sent.message_id, pictured: true }
}

function research(ctx: Context, question: string, quick: boolean, card?: number) {
  return begin(ctx, question, quick, (token, workspace) => startResearch(token, question, quick, workspace), card)
}

async function stop(ctx: Context) {
  const run = await getRun(ctx.from!.id)
  const token = await accessToken(ctx.from!.id)
  if (!run || !token)
    return ctx.reply(t('research-none'))
  await setRun(ctx.from!.id, { ...run, stopped: true })
  await stopResearch(token, run.chatId)
  return ctx.reply(t('research-stopping'))
}

export function askForQuestion(ctx: Context) {
  ctx.session.asking = 'research'
  return ctx.reply(t('research-ask'))
}

export async function resumeResearch(api: Api) {
  for (const telegramId of await runningIds())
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

// The live log, for this run and the next ones
feature.callbackQuery('live', logHandle('live-updates'), async (ctx) => {
  const liveUpdates = !(await getUser(ctx.from.id)).liveUpdates
  await updateUser(ctx.from.id, { liveUpdates })
  return ctx.answerCallbackQuery(t(liveUpdates ? 'research-live-on' : 'research-live-off'))
})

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

feature.callbackQuery(/^ask:(quick|deep):(\w+)$/, logHandle('research-button'), async (ctx) => {
  const [, depth, id] = ctx.match as RegExpMatchArray
  await ctx.answerCallbackQuery()
  const question = offered.get(id)
  if (!question)
    return ctx.reply(t('research-expired'))
  return research(ctx, question, depth === 'quick')
})

// A reply to an answer asks more in the same Sandworm chat
feature.on('message:text', async (ctx, next) => {
  const thread = await getThread(ctx.chat.id, ctx.msg.reply_to_message?.message_id)
  if (!thread || ctx.msg.text.startsWith('/'))
    return next()
  return begin(ctx, ctx.msg.text, thread.model === ctx.config.quickModel, token => askMore(token, thread, ctx.msg.text))
})

export { composer as researchFeature }
