// Notebook results sent to the chat: right after a run started here, and from scheduled runs every couple of minutes
import type { Notebook, RunReport } from '#root/notebooks/api.js'
import type { Report } from '#root/notebooks/reports.js'
import type { Api } from 'grammy'
import { setTimeout as wait } from 'node:timers/promises'
import { NOTEBOOK_ACTION, notebookData, reportsOffData } from '#root/bot/callback-data/notebooks.js'
import { clock, escape, toHtml } from '#root/bot/helpers/format.js'
import { notify } from '#root/bot/helpers/notify.js'
import { reportPicture } from '#root/images/cards.js'
import { tryImage } from '#root/images/render.js'
import { every } from '#root/jobs.js'
import { logger } from '#root/logger.js'
import { lastRun, notebooks, notebookUrl, publicUrl, results, summary } from '#root/notebooks/api.js'
import { activeReports, getReport, removeReport, saveReport } from '#root/notebooks/reports.js'
import { SandwormError } from '#root/sandworm/api.js'
import { accessToken } from '#root/sandworm/auth.js'
import { timeZoneOf } from '#root/users.js'
import { InlineKeyboard } from 'grammy'

const HOUR_MS = 3_600_000

export function countsLine(run: RunReport) {
  const total = run.cells.length
  const failed = (run.counts.error ?? 0) + (run.counts.aborted ?? 0)
  if (failed)
    return `${total - failed} of ${total} cells ran, ${failed} failed`
  return total === 1 ? 'its one cell ran' : `all ${total} cells ran`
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

export function digestPicture(title: string, run: RunReport, timeZone?: string) {
  const ran = lastRun(run)
  return tryImage(() => reportPicture(title, countsLine(run).replace(/^\w/, first => first.toUpperCase()), ran ? `Ran ${clock(Date.parse(ran), timeZone)}` : 'Not run yet'))
}

export function digestKeyboard(report: Pick<Report, 'workspaceId' | 'notebookId' | 'once'>, notebook?: Notebook) {
  const link = notebook ? publicUrl(notebook) : null
  const keyboard = link
    ? new InlineKeyboard().url('📖 Read the report', link)
    : new InlineKeyboard().text('🔗 Get a share link', notebookData.pack({ action: NOTEBOOK_ACTION.share, notebook: report.notebookId }))
  keyboard.url('✏️ Open editable', notebookUrl(report.workspaceId, report.notebookId)).row().text('▶️ Run again', notebookData.pack({ action: NOTEBOOK_ACTION.run, notebook: report.notebookId }))
  return report.once ? keyboard : keyboard.text('🔕 Stop reports', reportsOffData.pack({ notebook: report.notebookId }))
}

// A run that finished: its picture and write-up as a new message, so the person is alerted
async function deliverReport(api: Api, token: string, report: Report, run: RunReport) {
  const timeZone = await timeZoneOf(report.telegramId)
  const notebook = (await notebooks(token, report.workspaceId)).find(one => one.id === report.notebookId)
  const text = await digest(token, report, run, timeZone)
  await notify(api, report.telegramId, text, { reply_markup: digestKeyboard(report, notebook) }, await digestPicture(report.title, run, timeZone))
  if (report.once)
    await removeReport(report.telegramId, report.notebookId)
  else
    await saveReport({ ...report, lastRun: lastRun(run) })
}

// Runs being followed live; the two-minute round leaves them alone
const following = new Set<string>()
const closing = new AbortController()

// Waits on a run started here and sends its results the moment it ends. Sandworm holds each request until the run finishes, up to 45 seconds.
export async function followRun(api: Api, report: Report) {
  const key = `${report.telegramId}:${report.notebookId}`
  following.add(key)
  try {
    for (const until = Date.now() + 2 * HOUR_MS; Date.now() < until && !closing.signal.aborted;) {
      const token = await accessToken(report.telegramId)
      if (!token)
        return
      const run = await results(token, report.workspaceId, report.notebookId, 45)
      const ran = lastRun(run)
      if (run.status === 'idle' && ran && ran > (report.lastRun ?? ''))
        return await deliverReport(api, token, await getReport(report.telegramId, report.notebookId) ?? report, run)
      // Not started yet, or a run that changed nothing
      if (run.status === 'idle')
        await wait(10_000, undefined, { signal: closing.signal })
    }
  }
  catch (error) {
    if (!closing.signal.aborted)
      logger.warn({ msg: `Following a run failed for ${report.notebookId}`, err: error })
  }
  finally {
    following.delete(key)
  }
}

export function stopFollowing() {
  closing.abort()
}

// Every couple of minutes: any reported notebook with results newer than the last ones sent
export function runReports(api: Api) {
  every('notebook reports', 120, async () => {
    for (const report of await activeReports()) {
      try {
        if (following.has(`${report.telegramId}:${report.notebookId}`))
          continue
        const token = await accessToken(report.telegramId)
        if (!token)
          continue
        const run = await results(token, report.workspaceId, report.notebookId)
        const ran = lastRun(run)
        if (run.status !== 'idle' || !ran || ran <= (report.lastRun ?? ''))
          continue
        await deliverReport(api, token, report, run)
      }
      catch (error) {
        // A notebook that was deleted or left behind stops being reported
        if (error instanceof SandwormError && (error.status === 403 || error.status === 404))
          await removeReport(report.telegramId, report.notebookId)
        logger.warn({ msg: `Report check failed for ${report.notebookId}`, err: error })
      }
    }
  })
}
