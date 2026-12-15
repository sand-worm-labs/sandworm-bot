// Follows research that runs on after the update that started it: progress on screen, then the answer as a new message
import type { Activity, Outcome } from '#root/sandworm/research.js'
import type { Run, Thread } from '#root/sandworm/store.js'
import type { Api } from 'grammy'
import { duration, escape, toHtml } from '#root/bot/helpers/format.js'
import { Progress } from '#root/bot/helpers/progress.js'
import { sendWithPicture } from '#root/bot/helpers/reply.js'
import { translate as t } from '#root/bot/i18n.js'
import { researchButton, runningKeyboard } from '#root/bot/keyboards/research.js'
import { tryImage } from '#root/images/render.js'
import { findingPicture } from '#root/images/research.js'
import { logger } from '#root/logger.js'
import { results, shareLink } from '#root/notebooks/api.js'
import { accessToken } from '#root/sandworm/auth.js'
import { askMore, CARRY_ON, continuedElsewhere, cutShort, follow, highlights } from '#root/sandworm/research.js'
import { deleteRun, getRun, runningIds, setRun, setThread } from '#root/sandworm/store.js'
import { getUser, timeZoneOf } from '#root/users.js'
import { InlineKeyboard } from 'grammy'

// How many times Sandworm is asked to carry on after stopping at its limit
const MAX_ROUNDS = { quick: 1, deep: 4 }
// Stops listening when the bot shuts down. The research itself carries on and is picked up at the next start.
const closing = new AbortController()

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
  const thread: Thread = { chatId: run.chatId, url: run.url, model: run.model, quick: run.quick, notebookId: run.notebookId, workspaceId: run.workspaceId }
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
  // A quick answer is asked whether it should become a report of its own
  if (run.quick)
    keyboard.text('📓 Full report', researchButton(run.question, false))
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
export async function watch(api: Api, telegramId: number) {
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

// Research that was running when the bot last stopped
export async function resumeResearch(api: Api) {
  for (const telegramId of await runningIds())
    void watch(api, telegramId)
}

export function pauseResearch() {
  closing.abort()
}
