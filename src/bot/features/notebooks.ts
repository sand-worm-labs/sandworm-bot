import type { Context } from '#root/bot/context.js'
import type { Notebook, RunReport } from '#root/notebooks/api.js'
import type { Report } from '#root/notebooks/reports.js'
import type { Api } from 'grammy'
import { showAccount } from '#root/bot/features/login.js'
import { clock, escape, toHtml } from '#root/bot/format.js'
import { logHandle } from '#root/bot/helpers/logging.js'
import { notify } from '#root/bot/notify.js'
import { every } from '#root/jobs.js'
import { logger } from '#root/logger.js'
import { lastRun, notebooks, notebookUrl, removeSchedule, results, runNotebook, schedule, setSchedule, summary, workspaces } from '#root/notebooks/api.js'
import { activeReports, getReport, removeReport, reportedIds, saveReport } from '#root/notebooks/reports.js'
import { CHOICES, describeSchedule, ZONES } from '#root/notebooks/schedules.js'
import { SandwormError } from '#root/sandworm/api.js'
import { accessToken } from '#root/sandworm/auth.js'
import { getUser, timeZoneNamed, updateUser } from '#root/users.js'
import { Composer, InlineKeyboard } from 'grammy'

const PAGE = 8
const ICONS: Record<Notebook['runtime'], string> = { CLOUD: '☁️', BROWSER_DASHBOARD: '📊', BROWSER_ANALYSIS: '🧪' }
const KINDS: Record<Notebook['runtime'], string> = { CLOUD: 'Cloud notebook', BROWSER_DASHBOARD: 'Live dashboard', BROWSER_ANALYSIS: 'Browser analysis' }

// The workspace the bot works in: the one picked here, else the user's Sandworm default
async function workspaceOf(token: string, telegramId: number) {
  const { list, defaultId } = await workspaces(token)
  const picked = getUser(telegramId).workspaceId
  const workspace = list.find(one => one.id === picked) ?? list.find(one => one.id === defaultId) ?? list[0]
  return { workspace, all: list }
}

// Runs a screen that needs Sandworm: offers sign-in when there is none
async function signedIn(ctx: Context, work: (token: string) => Promise<unknown>) {
  const token = await accessToken(ctx.from!.id)
  if (!token)
    return showAccount(ctx, ctx.from!.id)
  try {
    return await work(token)
  }
  catch (error) {
    ctx.logger.error(error)
    const said = error instanceof SandwormError && error.status < 500 ? escape(error.message) : ctx.t('notebooks-error')
    return ctx.reply(said)
  }
}

// Edits the screen in place when it came from a button, so moving around keeps one message
function show(ctx: Context, text: string, keyboard: InlineKeyboard) {
  if (ctx.callbackQuery?.message)
    return ctx.editMessageText(text, { reply_markup: keyboard, link_preview_options: { is_disabled: true } })
  return ctx.reply(text, { reply_markup: keyboard, link_preview_options: { is_disabled: true } })
}

async function listScreen(ctx: Context, token: string, page: number) {
  const { workspace, all } = await workspaceOf(token, ctx.from!.id)
  const list = await notebooks(token, workspace.id)
  const reported = reportedIds(ctx.from!.id)
  const pages = Math.max(1, Math.ceil(list.length / PAGE))
  const at = Math.min(Math.max(0, page), pages - 1)
  const keyboard = new InlineKeyboard()
  for (const notebook of list.slice(at * PAGE, at * PAGE + PAGE))
    keyboard.text(`${reported.has(notebook.id) ? '📬 ' : ''}${ICONS[notebook.runtime] ?? '📓'} ${notebook.title.slice(0, 48)}`, `nb:o:${notebook.id}`).row()
  if (pages > 1) {
    keyboard.text(at > 0 ? '‹ Newer' : ' ', at > 0 ? `nb:l:${at - 1}` : 'noop')
      .text(`${at + 1} / ${pages}`, 'noop')
      .text(at < pages - 1 ? 'Older ›' : ' ', at < pages - 1 ? `nb:l:${at + 1}` : 'noop')
      .row()
  }
  if (all.length > 1)
    keyboard.text('🔁 Switch workspace', 'nb:ws')
  const text = list.length
    ? `📓 <b>Notebooks</b> · ${escape(workspace.name)}\n${ctx.t('notebooks-legend')}`
    : `📓 <b>Notebooks</b> · ${escape(workspace.name)}\n${ctx.t('notebooks-empty')}`
  return show(ctx, text, keyboard)
}

export function showNotebooks(ctx: Context, page = 0) {
  return signedIn(ctx, token => listScreen(ctx, token, page))
}

async function cardScreen(ctx: Context, token: string, notebookId: string) {
  const telegramId = ctx.from!.id
  const { workspace } = await workspaceOf(token, telegramId)
  const notebook = (await notebooks(token, workspace.id)).find(one => one.id === notebookId)
  if (!notebook)
    return ctx.reply(ctx.t('notebooks-gone'))
  const timeZone = getUser(telegramId).timezone ?? undefined
  const cloud = notebook.runtime === 'CLOUD'
  const [schedules, run] = cloud ? await Promise.all([schedule(token, notebookId), results(token, workspace.id, notebookId)]) : [[], null]
  const active = schedules.find(one => one.isActive)
  const report = getReport(telegramId, notebookId)
  const ran = run && lastRun(run)
  const lines = [
    `📓 <b>${escape(notebook.title)}</b>`,
    `${ICONS[notebook.runtime]} ${KINDS[notebook.runtime]} · edited ${clock(Date.parse(notebook.updatedAt), timeZone)}`,
  ]
  if (cloud) {
    lines.push(active ? `⏰ Runs ${describeSchedule(active)}${active.nextExecutionAt ? `, next ${clock(Date.parse(active.nextExecutionAt), timeZone)}` : ''}` : '⏰ Not scheduled')
    lines.push(run?.status === 'running' ? `▶️ Running now${run.progress ? ` (${run.progress.completed} of ${run.progress.total} cells)` : ''}` : ran ? `🕘 Last ran ${clock(Date.parse(ran), timeZone)}: ${countsLine(run!)}` : '🕘 Never run')
    lines.push(report && !report.once ? '📬 New results come to this chat' : '📭 Results are not sent here')
  }
  else {
    lines.push(ctx.t('notebooks-browser'))
  }
  const keyboard = new InlineKeyboard()
  if (cloud) {
    keyboard.text('▶️ Run now', `nb:r:${notebookId}`).text('📄 Latest results', `nb:x:${notebookId}`).row()
    keyboard.text('⏰ Schedule', `nb:s:${notebookId}`).text(report && !report.once ? '🔕 Stop reports' : '📬 Send results here', `nb:p:${notebookId}`).row()
  }
  keyboard.url('🌐 Open in Sandworm', notebookUrl(workspace.id, notebookId)).row().text('‹ All notebooks', 'nb:l:0')
  return show(ctx, lines.join('\n'), keyboard)
}

function countsLine(run: RunReport) {
  const total = run.cells.length
  const failed = (run.counts.error ?? 0) + (run.counts.aborted ?? 0)
  return failed ? `${total - failed} of ${total} cells ran, ${failed} failed` : `all ${total} cells ran`
}

// A finished run, ready to read in the chat
export async function digest(token: string, report: Pick<Report, 'workspaceId' | 'notebookId' | 'title'>, run: RunReport, timeZone?: string) {
  const written = await summary(token, report.workspaceId, report.notebookId).catch(() => null)
  const ran = lastRun(run)
  const failed = run.cells.filter(cell => cell.state === 'error').slice(0, 3)
  const lines = [`📬 <b>${escape(report.title)}</b>`, `Ran ${ran ? clock(Date.parse(ran), timeZone) : ''} · ${countsLine(run)}`]
  if (written) {
    lines.push('', written.heading ? `<b>${escape(written.heading)}</b>` : '', toHtml(written.body.slice(0, 1500)))
  }
  else {
    const output = run.cells.toReversed().flatMap(cell => cell.outputs ?? []).find(item => item.text && (item.type === 'stdout' || item.type === 'markdown'))
    if (output)
      lines.push('', '<b>Latest output</b>', `<pre>${escape(output.text!.slice(0, 700))}</pre>`)
  }
  for (const cell of failed)
    lines.push('', `⚠️ <b>${escape(cell.title || 'A cell')}</b> failed: ${escape((cell.error?.message ?? '').split('\n')[0].slice(0, 160))}`)
  return lines.filter((line, index, all) => line || all[index - 1]).join('\n')
}

function digestKeyboard(report: Pick<Report, 'workspaceId' | 'notebookId' | 'once'>) {
  const keyboard = new InlineKeyboard().url('🌐 Open notebook', notebookUrl(report.workspaceId, report.notebookId)).text('▶️ Run again', `nb:r:${report.notebookId}`)
  return report.once ? keyboard : keyboard.row().text('🔕 Stop these reports', `nb:off:${report.notebookId}`)
}

async function toggleReports(ctx: Context, token: string, notebookId: string) {
  const telegramId = ctx.from!.id
  const current = getReport(telegramId, notebookId)
  if (current && !current.once) {
    removeReport(telegramId, notebookId)
    return cardScreen(ctx, token, notebookId)
  }
  const { workspace } = await workspaceOf(token, telegramId)
  const notebook = (await notebooks(token, workspace.id)).find(one => one.id === notebookId)
  const run = await results(token, workspace.id, notebookId)
  saveReport({ telegramId, workspaceId: workspace.id, notebookId, title: notebook?.title ?? 'Notebook', lastRun: lastRun(run), once: false })
  return cardScreen(ctx, token, notebookId)
}

async function runNow(ctx: Context, token: string, notebookId: string) {
  const telegramId = ctx.from!.id
  const { workspace } = await workspaceOf(token, telegramId)
  const notebook = (await notebooks(token, workspace.id)).find(one => one.id === notebookId)
  if (!notebook)
    return ctx.reply(ctx.t('notebooks-gone'))
  const before = lastRun(await results(token, workspace.id, notebookId))
  await runNotebook(token, workspace.id, notebookId)
  // The results come here when it finishes, whether or not reports are on
  if (!getReport(telegramId, notebookId))
    saveReport({ telegramId, workspaceId: workspace.id, notebookId, title: notebook.title, lastRun: before, once: true })
  return ctx.reply(ctx.t('notebooks-running', { title: escape(notebook.title) }))
}

async function latest(ctx: Context, token: string, notebookId: string) {
  const { workspace } = await workspaceOf(token, ctx.from!.id)
  const notebook = (await notebooks(token, workspace.id)).find(one => one.id === notebookId)
  const run = await results(token, workspace.id, notebookId)
  if (!lastRun(run))
    return ctx.reply(ctx.t('notebooks-never-ran'))
  const report = { workspaceId: workspace.id, notebookId, title: notebook?.title ?? 'Notebook', once: true }
  return ctx.reply(await digest(token, report, run, getUser(ctx.from!.id).timezone ?? undefined), { reply_markup: digestKeyboard(report), link_preview_options: { is_disabled: true } })
}

function zoneKeyboard(notebookId?: string) {
  const keyboard = new InlineKeyboard()
  ZONES.forEach((zone, index) => keyboard.text(zone.replace('_', ' '), `tz:${index}:${notebookId ?? ''}`))
  return keyboard.toFlowed(3)
}

function askZone(ctx: Context, notebookId?: string) {
  ctx.session.asking = 'timezone'
  ctx.session.scheduleFor = notebookId
  return show(ctx, ctx.t('timezone-ask'), zoneKeyboard(notebookId))
}

async function scheduleScreen(ctx: Context, token: string, notebookId: string) {
  const timeZone = getUser(ctx.from!.id).timezone
  if (!timeZone)
    return askZone(ctx, notebookId)
  const current = (await schedule(token, notebookId)).find(one => one.isActive)
  const choice = (code: string) => `nb:c:${code}:${notebookId}`
  const keyboard = new InlineKeyboard()
    .text(CHOICES.h.label, choice('h'))
    .row()
  for (const code of ['d06', 'd09', 'd12', 'd18'])
    keyboard.text(`Daily ${CHOICES[code].label}`, choice(code))
  keyboard.row().text(CHOICES.w09.label, choice('w09'))
  if (current)
    keyboard.text('Turn off', choice('off'))
  keyboard.row().text(`🌍 ${timeZone}`, `tz:change:${notebookId}`).text('‹ Back', `nb:o:${notebookId}`)
  const now = current ? ctx.t('schedule-now', { when: describeSchedule(current) }) : ctx.t('schedule-none')
  return show(ctx, `⏰ <b>When should it run?</b>\n${now}\n\n${ctx.t('schedule-hint', { zone: timeZone })}`, keyboard)
}

async function setRunTime(ctx: Context, token: string, code: string, notebookId: string) {
  const telegramId = ctx.from!.id
  const { workspace } = await workspaceOf(token, telegramId)
  if (code === 'off') {
    await removeSchedule(token, workspace.id, notebookId)
    return cardScreen(ctx, token, notebookId)
  }
  await setSchedule(token, workspace.id, notebookId, CHOICES[code].cron, getUser(telegramId).timezone ?? 'UTC')
  // A schedule set from here is for reading here
  const current = getReport(telegramId, notebookId)
  if (!current || current.once) {
    const notebook = (await notebooks(token, workspace.id)).find(one => one.id === notebookId)
    const run = await results(token, workspace.id, notebookId)
    saveReport({ telegramId, workspaceId: workspace.id, notebookId, title: notebook?.title ?? 'Notebook', lastRun: lastRun(run), once: false })
  }
  return cardScreen(ctx, token, notebookId)
}

export async function setZone(ctx: Context, zone: string) {
  updateUser(ctx.from!.id, { timezone: zone })
  const notebookId = ctx.session.scheduleFor
  ctx.session.asking = undefined
  ctx.session.scheduleFor = undefined
  if (notebookId)
    return signedIn(ctx, token => scheduleScreen(ctx, token, notebookId))
  return ctx.reply(ctx.t('timezone-set', { zone }))
}

// A typed zone, from the time zone question
export function typedZone(ctx: Context, text: string) {
  const zone = timeZoneNamed(text.trim().replaceAll(' ', '_'))
  if (!zone) {
    // Still waiting for one
    ctx.session.asking = 'timezone'
    return ctx.reply(ctx.t('timezone-unknown'))
  }
  return setZone(ctx, zone)
}

// Every couple of minutes: any reported notebook with results newer than the last ones sent
export function runReports(api: Api) {
  every('notebook reports', 120, async () => {
    for (const report of activeReports()) {
      try {
        const token = await accessToken(report.telegramId)
        if (!token)
          continue
        const run = await results(token, report.workspaceId, report.notebookId)
        const ran = lastRun(run)
        if (run.status !== 'idle' || !ran || ran <= (report.lastRun ?? ''))
          continue
        const text = await digest(token, report, run, getUser(report.telegramId).timezone ?? undefined)
        await notify(api, report.telegramId, text, { reply_markup: digestKeyboard(report) })
        if (report.once)
          removeReport(report.telegramId, report.notebookId)
        else
          saveReport({ ...report, lastRun: ran })
      }
      catch (error) {
        // A notebook that was deleted or left behind stops being reported
        if (error instanceof SandwormError && (error.status === 403 || error.status === 404))
          removeReport(report.telegramId, report.notebookId)
        logger.warn({ msg: `Report check failed for ${report.notebookId}`, err: error })
      }
    }
  })
}

const composer = new Composer<Context>()

const feature = composer.chatType('private')

feature.command('notebooks', logHandle('command-notebooks'), ctx => showNotebooks(ctx))

feature.command('timezone', logHandle('command-timezone'), ctx => askZone(ctx))

feature.callbackQuery('noop', ctx => ctx.answerCallbackQuery())

feature.callbackQuery('menu:notebooks', logHandle('menu-notebooks'), async (ctx) => {
  await ctx.answerCallbackQuery()
  return showNotebooks(ctx)
})

feature.callbackQuery(/^nb:l:(\d+)$/, logHandle('notebooks-page'), async (ctx) => {
  await ctx.answerCallbackQuery()
  return showNotebooks(ctx, Number((ctx.match as RegExpMatchArray)[1]))
})

feature.callbackQuery('nb:ws', logHandle('notebooks-workspaces'), async (ctx) => {
  await ctx.answerCallbackQuery()
  return signedIn(ctx, async (token) => {
    const { list } = await workspaces(token)
    const keyboard = new InlineKeyboard()
    list.forEach(workspace => keyboard.text(workspace.name.slice(0, 40), `nb:w:${workspace.id}`).row())
    return show(ctx, ctx.t('notebooks-pick-workspace'), keyboard)
  })
})

feature.callbackQuery(/^nb:w:([\w-]+)$/, logHandle('notebooks-workspace'), async (ctx) => {
  await ctx.answerCallbackQuery()
  updateUser(ctx.from.id, { workspaceId: (ctx.match as RegExpMatchArray)[1] })
  return showNotebooks(ctx)
})

const actions: Record<string, (ctx: Context, token: string, notebookId: string) => Promise<unknown>> = {
  o: cardScreen,
  r: runNow,
  x: latest,
  s: scheduleScreen,
  p: toggleReports,
}

feature.callbackQuery(/^nb:([orxsp]):([\w-]+)$/, logHandle('notebook'), async (ctx) => {
  const [, action, notebookId] = ctx.match as RegExpMatchArray
  await ctx.answerCallbackQuery()
  return signedIn(ctx, token => actions[action](ctx, token, notebookId))
})

feature.callbackQuery(/^nb:off:([\w-]+)$/, logHandle('notebook-reports-off'), async (ctx) => {
  removeReport(ctx.from.id, (ctx.match as RegExpMatchArray)[1])
  await ctx.answerCallbackQuery(ctx.t('notebooks-reports-off'))
  return ctx.editMessageReplyMarkup()
})

feature.callbackQuery(/^nb:c:(\w+):([\w-]+)$/, logHandle('notebook-schedule'), async (ctx) => {
  const [, code, notebookId] = ctx.match as RegExpMatchArray
  await ctx.answerCallbackQuery()
  return signedIn(ctx, token => setRunTime(ctx, token, code, notebookId))
})

feature.callbackQuery(/^tz:change:([\w-]+)$/, async (ctx) => {
  await ctx.answerCallbackQuery()
  return askZone(ctx, (ctx.match as RegExpMatchArray)[1])
})

feature.callbackQuery(/^tz:(\d+):([\w-]*)$/, logHandle('timezone'), async (ctx) => {
  const [, index, notebookId] = ctx.match as RegExpMatchArray
  await ctx.answerCallbackQuery()
  ctx.session.scheduleFor = notebookId || undefined
  return setZone(ctx, ZONES[Number(index)] ?? 'UTC')
})

export { composer as notebooksFeature }
