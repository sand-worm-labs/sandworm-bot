import type { Context } from '#root/bot/context.js'
import type { Workspace } from '#root/notebooks/api.js'
import type { Job } from '#root/sandworm/research.js'
import type { Run, Thread } from '#root/sandworm/store.js'
import { isAgentOn } from '#root/agent/keys.js'
import { researchOfferData } from '#root/bot/callback-data/research.js'
import { accountUnavailable } from '#root/bot/handlers/account.js'
import { ago, clock, escape } from '#root/bot/helpers/format.js'
import { translate as t } from '#root/bot/i18n.js'
import { rememberQuestion, runningKeyboard, stopKeyboard } from '#root/bot/keyboards/research.js'
import { watch } from '#root/bot/workers/research.js'
import { tryImage } from '#root/images/render.js'
import { RESEARCH_STEPS, workingPicture } from '#root/images/research.js'
import { chosenWorkspace } from '#root/notebooks/api.js'
import { accessToken } from '#root/sandworm/auth.js'
import { reportFor, startByRule } from '#root/sandworm/notebook-rule.js'
import { askMore, MAX_QUESTION, stopResearch } from '#root/sandworm/research.js'
import { getRun, setRun } from '#root/sandworm/store.js'
import { getUser, timeZoneOf } from '#root/users.js'
import { InlineKeyboard, InputFile } from 'grammy'

// The research card: a quick answer, or a report, which is where a report is confirmed before any notebook is made.
// A question with a report already offers to update it.
export async function offerResearch(ctx: Context, question: string) {
  const id = rememberQuestion(question)
  const choice = (choice: string) => researchOfferData.pack({ choice, question: id })
  const kept = await reportFor(ctx.from!.id, question)
  const report = kept ? t('research-offer-update', { built: ago(kept.updatedAt / 1000) }) : t('research-offer-new')
  const keyboard = new InlineKeyboard()
  // Without the chat agent, a "quick answer" would still start Sandworm in a notebook.
  // Keep notebook creation behind the user's explicit choice to make or update a report.
  if (isAgentOn())
    keyboard.text('⚡ Quick answer', choice('quick'))
  keyboard.text(kept ? '🔄 Update report' : '📓 New report', choice('deep')).row()
  // Three or four words may still be a token's name
  if (!question.includes('?') && question.split(' ').length <= 4)
    keyboard.text('🛡 It is a token name', choice('token')).row()
  keyboard.text('Cancel', choice('cancel'))
  return ctx.reply(t('research-offer', { question: escape(question), report }), { reply_markup: keyboard })
}

export function askForQuestion(ctx: Context) {
  ctx.session.asking = 'research'
  return ctx.reply(t('research-ask'))
}

// The question for a deep research report, which builds a notebook
export function askForDeepQuestion(ctx: Context) {
  ctx.session.asking = 'deep'
  return ctx.reply(t('research-ask-deep'))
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

// Starts a job and hands it to the watcher. A card that offered it becomes its progress message.
async function begin(ctx: Context, question: string, quick: boolean, start: (token: string, workspace: Workspace) => Promise<Job>, card?: number) {
  const telegramId = ctx.from!.id
  const chat = ctx.chat!.id
  if (await getRun(telegramId))
    return ctx.reply(t('research-busy'), { reply_markup: stopKeyboard() })
  if (question.length > MAX_QUESTION)
    return ctx.reply(t('research-too-long', { limit: String(MAX_QUESTION) }))
  const token = await accessToken(telegramId)
  // The card stays, so it can be pressed again once Sandworm answers
  if (!token)
    return accountUnavailable(ctx)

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

// A report the person confirmed on the research card
export function research(ctx: Context, question: string, card?: number) {
  return begin(ctx, question, false, (token, workspace) => startByRule(token, ctx.from!.id, question, workspace), card)
}

// Quick answers ran on this model before threads kept whether they were quick
const OLD_QUICK_MODEL = 'anthropic/claude-haiku-5.5'

// A reply to an earlier answer, asked in the same Sandworm chat
export function askInThread(ctx: Context, thread: Thread, question: string) {
  return begin(ctx, question, thread.quick ?? thread.model === OLD_QUICK_MODEL, token => askMore(token, thread, question))
}

export async function stop(ctx: Context) {
  const run = await getRun(ctx.from!.id)
  const token = await accessToken(ctx.from!.id)
  if (!run || !token)
    return ctx.reply(t('research-none'))
  await setRun(ctx.from!.id, { ...run, stopped: true })
  await stopResearch(token, run.chatId)
  return ctx.reply(t('research-stopping'))
}
