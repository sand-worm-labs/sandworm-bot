import type { NotebookAction } from '#root/bot/callback-data/notebooks.js'
import type { Context } from '#root/bot/context.js'
import type { Notebook } from '#root/notebooks/api.js'
import { changeTimeZoneData, NOTEBOOK_ACTION, notebookData, notebooksPageData, scheduleData, timeZoneData, workspaceData, workspacesData } from '#root/bot/callback-data/notebooks.js'
import { withAccount } from '#root/bot/handlers/account.js'
import { clock, escape } from '#root/bot/helpers/format.js'
import { replyOrEdit, sendWithPicture, withNote } from '#root/bot/helpers/reply.js'
import { addPager, pageOf } from '#root/bot/keyboards/pager.js'
import { countsLine, digest, digestKeyboard, digestPicture, followRun } from '#root/bot/workers/reports.js'
import { tryImage } from '#root/images/render.js'
import { NOTEBOOK_STEPS, workingPicture } from '#root/images/research.js'
import { chosenWorkspace, lastRun, notebooks, notebookUrl, removeSchedule, results, runNotebook, schedule, setSchedule, shareLink, workspaces } from '#root/notebooks/api.js'
import { getReport, removeReport, reportedIds, saveReport } from '#root/notebooks/reports.js'
import { CHOICES, describeSchedule, ZONES } from '#root/notebooks/schedules.js'
import { getUser, timeZoneNamed, timeZoneOf, updateUser } from '#root/users.js'
import { InlineKeyboard } from 'grammy'

const PAGE = 8
const ICONS: Record<Notebook['runtime'], string> = { CLOUD: '☁️', BROWSER_DASHBOARD: '📊', BROWSER_ANALYSIS: '🧪' }
const KINDS: Record<Notebook['runtime'], string> = { CLOUD: 'Cloud notebook', BROWSER_DASHBOARD: 'Live dashboard', BROWSER_ANALYSIS: 'Browser analysis' }

const open = (notebook: string) => notebookData.pack({ action: NOTEBOOK_ACTION.open, notebook })

async function findNotebook(token: string, workspaceId: string, notebookId: string) {
  return (await notebooks(token, workspaceId)).find(one => one.id === notebookId)
}

async function listScreen(ctx: Context, token: string, page: number) {
  const { workspace, all } = await chosenWorkspace(token, ctx.from!.id)
  const list = await notebooks(token, workspace.id)
  const reported = await reportedIds(ctx.from!.id)
  const shown = pageOf(list, page, PAGE)
  const keyboard = new InlineKeyboard()
  for (const notebook of shown.items)
    keyboard.text(`${reported.has(notebook.id) ? '📬 ' : ''}${ICONS[notebook.runtime] ?? '📓'} ${notebook.title.slice(0, 48)}`, open(notebook.id)).row()
  addPager(keyboard, shown, at => notebooksPageData.pack({ page: at }), { back: '‹ Newer', next: 'Older ›' })
  if (all.length > 1)
    keyboard.text('🔁 Switch workspace', workspacesData.pack({}))
  const text = `📓 <b>Notebooks</b> · ${escape(workspace.name)}\n${ctx.t(list.length ? 'notebooks-legend' : 'notebooks-empty')}`
  return replyOrEdit(ctx, text, keyboard)
}

export function showNotebooks(ctx: Context, page = 0) {
  return withNote(ctx, ctx.t('notebooks-loading'), () => withAccount(ctx, token => listScreen(ctx, token, page)))
}

export function showWorkspaces(ctx: Context) {
  return withAccount(ctx, async (token) => {
    const { list } = await workspaces(token)
    const keyboard = new InlineKeyboard()
    list.forEach(workspace => keyboard.text(workspace.name.slice(0, 40), workspaceData.pack({ workspace: workspace.id })).row())
    return replyOrEdit(ctx, ctx.t('notebooks-pick-workspace'), keyboard)
  })
}

export async function pickWorkspace(ctx: Context, workspaceId: string) {
  await updateUser(ctx.from!.id, { workspaceId })
  return showNotebooks(ctx)
}

async function cardScreen(ctx: Context, token: string, notebookId: string) {
  const telegramId = ctx.from!.id
  const { workspace } = await chosenWorkspace(token, telegramId)
  const notebook = await findNotebook(token, workspace.id, notebookId)
  if (!notebook)
    return ctx.reply(ctx.t('notebooks-gone'))
  const timeZone = await timeZoneOf(telegramId)
  const cloud = notebook.runtime === 'CLOUD'
  const [schedules, run] = cloud ? await Promise.all([schedule(token, notebookId), results(token, workspace.id, notebookId)]) : [[], null]
  const active = schedules.find(one => one.isActive)
  const report = await getReport(telegramId, notebookId)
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
  const action = (action: NotebookAction) => notebookData.pack({ action, notebook: notebookId })
  const keyboard = new InlineKeyboard()
  if (cloud) {
    keyboard.text('▶️ Run now', action(NOTEBOOK_ACTION.run)).text('📄 Latest results', action(NOTEBOOK_ACTION.results)).row()
    keyboard.text('⏰ Schedule', action(NOTEBOOK_ACTION.schedule)).text(report && !report.once ? '🔕 Stop reports' : '📬 Send results here', action(NOTEBOOK_ACTION.reports)).row()
  }
  keyboard.url('🌐 Open in Sandworm', notebookUrl(workspace.id, notebookId)).row().text('‹ All notebooks', notebooksPageData.pack({ page: 0 }))
  return replyOrEdit(ctx, lines.join('\n'), keyboard)
}

// Reports on: every new run's results come here
async function reportHere(ctx: Context, token: string, workspaceId: string, notebookId: string) {
  const notebook = await findNotebook(token, workspaceId, notebookId)
  const run = await results(token, workspaceId, notebookId)
  await saveReport({ telegramId: ctx.from!.id, workspaceId, notebookId, title: notebook?.title ?? 'Notebook', lastRun: lastRun(run), once: false })
}

async function toggleReports(ctx: Context, token: string, notebookId: string) {
  const telegramId = ctx.from!.id
  const current = await getReport(telegramId, notebookId)
  if (current && !current.once)
    await removeReport(telegramId, notebookId)
  else
    await reportHere(ctx, token, (await chosenWorkspace(token, telegramId)).workspace.id, notebookId)
  return cardScreen(ctx, token, notebookId)
}

async function runNow(ctx: Context, token: string, notebookId: string) {
  const telegramId = ctx.from!.id
  const { workspace } = await chosenWorkspace(token, telegramId)
  const notebook = await findNotebook(token, workspace.id, notebookId)
  if (!notebook)
    return ctx.reply(ctx.t('notebooks-gone'))
  const before = lastRun(await results(token, workspace.id, notebookId))
  await runNotebook(token, workspace.id, notebookId)
  // The results come here when it finishes, whether or not reports are on
  if (!await getReport(telegramId, notebookId))
    await saveReport({ telegramId, workspaceId: workspace.id, notebookId, title: notebook.title, lastRun: before, once: true })
  void followRun(ctx.api, (await getReport(telegramId, notebookId))!)
  const started = `Started ${clock(Date.now(), await timeZoneOf(telegramId))}`
  const picture = await tryImage(() => workingPicture({ label: 'Running notebook', title: notebook.title, started, steps: NOTEBOOK_STEPS }))
  const keyboard = new InlineKeyboard().url('👀 Watch it live', notebookUrl(workspace.id, notebookId))
  return sendWithPicture(ctx.api, ctx.chat!.id, picture, ctx.t('notebooks-running', { title: escape(notebook.title) }), { reply_markup: keyboard })
}

async function share(ctx: Context, token: string, notebookId: string) {
  const { workspace } = await chosenWorkspace(token, ctx.from!.id)
  const link = await shareLink(token, notebookId, workspace.id).catch(() => null)
  if (!link)
    return ctx.reply(ctx.t('notebooks-share-failed'))
  return ctx.reply(ctx.t('notebooks-shared'), { reply_markup: new InlineKeyboard().url('📖 Read the report', link) })
}

async function latest(ctx: Context, token: string, notebookId: string) {
  const { workspace } = await chosenWorkspace(token, ctx.from!.id)
  const notebook = await findNotebook(token, workspace.id, notebookId)
  const run = await results(token, workspace.id, notebookId)
  if (!lastRun(run))
    return ctx.reply(ctx.t('notebooks-never-ran'))
  const report = { workspaceId: workspace.id, notebookId, title: notebook?.title ?? 'Notebook', once: true }
  const timeZone = await timeZoneOf(ctx.from!.id)
  const picture = await digestPicture(report.title, run, timeZone)
  return sendWithPicture(ctx.api, ctx.chat!.id, picture, await digest(token, report, run, timeZone), { reply_markup: digestKeyboard(report, notebook) })
}

function zoneKeyboard(notebookId = '') {
  const keyboard = new InlineKeyboard()
  ZONES.forEach((zone, index) => keyboard.text(zone.replace('_', ' '), timeZoneData.pack({ index, notebook: notebookId })))
  return keyboard.toFlowed(3)
}

// Asked before a schedule is set, so its times are the person's own
export function askZone(ctx: Context, notebookId?: string) {
  ctx.session.asking = 'timezone'
  ctx.session.scheduleFor = notebookId
  return replyOrEdit(ctx, ctx.t('timezone-ask'), zoneKeyboard(notebookId))
}

async function scheduleScreen(ctx: Context, token: string, notebookId: string) {
  const timeZone = (await getUser(ctx.from!.id)).timezone
  if (!timeZone)
    return askZone(ctx, notebookId)
  const current = (await schedule(token, notebookId)).find(one => one.isActive)
  const choice = (choice: string) => scheduleData.pack({ choice, notebook: notebookId })
  const keyboard = new InlineKeyboard()
    .text(CHOICES.h.label, choice('h'))
    .row()
  for (const code of ['d06', 'd09', 'd12', 'd18'])
    keyboard.text(`Daily ${CHOICES[code].label}`, choice(code))
  keyboard.row().text(CHOICES.w09.label, choice('w09'))
  if (current)
    keyboard.text('Turn off', choice('off'))
  keyboard.row().text(`🌍 ${timeZone}`, changeTimeZoneData.pack({ notebook: notebookId })).text('‹ Back', open(notebookId))
  const now = current ? ctx.t('schedule-now', { when: describeSchedule(current) }) : ctx.t('schedule-none')
  return replyOrEdit(ctx, `⏰ <b>When should it run?</b>\n${now}\n\n${ctx.t('schedule-hint', { zone: timeZone })}`, keyboard)
}

async function setRunTime(ctx: Context, token: string, choice: string, notebookId: string) {
  const telegramId = ctx.from!.id
  const { workspace } = await chosenWorkspace(token, telegramId)
  if (choice === 'off') {
    await removeSchedule(token, workspace.id, notebookId)
    return cardScreen(ctx, token, notebookId)
  }
  await setSchedule(token, workspace.id, notebookId, CHOICES[choice].cron, (await getUser(telegramId)).timezone ?? 'UTC')
  // A schedule set from here is for reading here
  const current = await getReport(telegramId, notebookId)
  if (!current || current.once)
    await reportHere(ctx, token, workspace.id, notebookId)
  return cardScreen(ctx, token, notebookId)
}

export function chooseRunTime(ctx: Context, choice: string, notebookId: string) {
  return withAccount(ctx, token => setRunTime(ctx, token, choice, notebookId))
}

export async function setZone(ctx: Context, zone: string) {
  await updateUser(ctx.from!.id, { timezone: zone })
  const notebookId = ctx.session.scheduleFor
  ctx.session.asking = undefined
  ctx.session.scheduleFor = undefined
  if (notebookId)
    return withAccount(ctx, token => scheduleScreen(ctx, token, notebookId))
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

const ACTIONS: Record<NotebookAction, (ctx: Context, token: string, notebookId: string) => Promise<unknown>> = {
  [NOTEBOOK_ACTION.open]: cardScreen,
  [NOTEBOOK_ACTION.run]: runNow,
  [NOTEBOOK_ACTION.results]: latest,
  [NOTEBOOK_ACTION.schedule]: scheduleScreen,
  [NOTEBOOK_ACTION.reports]: toggleReports,
  [NOTEBOOK_ACTION.share]: share,
}

// False for a code this version does not know
export function notebookAction(ctx: Context, action: string, notebookId: string) {
  const act = ACTIONS[action as NotebookAction]
  if (!act)
    return false
  return withAccount(ctx, token => act(ctx, token, notebookId))
}
