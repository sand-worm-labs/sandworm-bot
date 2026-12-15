// What a running report is doing, in plain words: the line under its picture, an optional live log, and the moments
// worth a message of their own (a step that failed, one that is taking long). No network calls: the watcher feeds it.
import type { Cell } from '#root/notebooks/api.js'
import type { Activity } from '#root/sandworm/research.js'
import { clock, duration, escape } from '#root/bot/helpers/format.js'
import { STEPS } from '#root/sandworm/research.js'

// A step running this long gets a message, once
const SLOW_MS = 4 * 60_000
const LOG_LINES = 14

const ERRORS: [RegExp, string][] = [
  [/429|rate.?limit|too many requests/i, 'the data source is rate-limiting requests'],
  [/paidplanrequired|credits|quota|402|payment required/i, 'the data source is out of credits or needs a paid plan'],
  [/timed? ?out|deadline/i, 'a request took too long'],
  [/connection|max retries|refused|unreachable|name or service not known/i, 'the data source could not be reached'],
  [/\b(?:name|key|type|attribute|index|value|zerodivision)error\b/i, 'the cell\'s code has a bug'],
  [/syntaxerror/i, 'the cell\'s code has a typo'],
]

// A cell's error in words a trader reads, with the original first line for anyone who wants it
export function friendlyError(message = '') {
  const first = message.split('\n').find(line => line.trim())?.trim().slice(0, 140) ?? 'unknown error'
  const plain = ERRORS.find(([pattern]) => pattern.test(message))?.[1]
  return plain ? `${plain} (${escape(first)})` : escape(first)
}

export interface Notice { key: string, text: string }

export class Progress {
  now = 'Reading your question'
  private lines: string[] = []
  private added = new Set<string>()
  private ran = new Set<string>()
  private failed = new Set<string>()
  // The last result each cell had when first seen, so older runs are not reported as news
  private baseline: Map<string, string> | null = null
  private seenResults = new Set<string>()
  private runningSince = new Map<string, number>()
  private noticed = new Set<string>()
  changed = true

  constructor(private timeZone?: string) {}

  private add(line: string, at = Date.now()) {
    this.lines.push(`<code>${clock(at, this.timeZone).replace(' UTC', '')}</code> ${line}`)
    this.lines = this.lines.slice(-LOG_LINES)
    this.changed = true
  }

  private notice(key: string, text: string): Notice[] {
    if (this.noticed.has(key))
      return []
    this.noticed.add(key)
    return [{ key, text }]
  }

  activity(activity: Activity) {
    if (activity.kind === 'cell') {
      this.added.add(activity.title)
      this.now = `${activity.action === 'created' ? '🧱 Added' : '✏️ Changed'} “${escape(activity.title)}”`
      this.add(this.now)
      return
    }
    if (activity.kind === 'text') {
      const said = activity.text.trim().replace(/\s+/g, ' ')
      if (said)
        this.add(`💬 ${escape(said.slice(0, 220))}${said.length > 220 ? '…' : ''}`)
      return
    }
    const step = STEPS[activity.name]
    if (!step)
      return
    this.now = step
    // Cells are logged from the notebook itself; these say what the agent is doing between them
    if (!['add_cell', 'update_cell', 'run_notebook', 'get_run_results'].includes(activity.name))
      this.add(`🔎 ${step}`)
  }

  // The notebook's cells, read every few seconds. Returns what deserves a message of its own.
  cells(cells: Cell[], at = Date.now()): Notice[] {
    if (!this.baseline) {
      this.baseline = new Map(cells.map(cell => [cell.id, cell.executedAt ?? '']))
      return []
    }
    const notices: Notice[] = []
    for (const cell of cells) {
      const title = escape(cell.title || 'a cell')
      if (cell.state === 'running' || cell.state === 'queued') {
        if (!this.runningSince.has(cell.id)) {
          this.runningSince.set(cell.id, at)
          this.add(`▶️ Running “${title}”`, at)
        }
        const since = this.runningSince.get(cell.id)!
        this.now = `▶️ Running “${title}” · ${duration(since)}`
        if (at - since >= SLOW_MS)
          notices.push(...this.notice(`slow:${cell.id}`, `⏳ “${title}” has been running for ${duration(since)}. Big data pulls can take a while: keep waiting, or tap 🛑 Stop.`))
        continue
      }
      const since = this.runningSince.get(cell.id)
      this.runningSince.delete(cell.id)
      const result = `${cell.id}:${cell.executedAt}`
      const isNew = cell.executedAt && cell.executedAt !== this.baseline.get(cell.id) && !this.seenResults.has(result)
      if (!isNew)
        continue
      this.seenResults.add(result)
      const took = since ? ` in ${duration(since)}` : ''
      if (cell.state === 'success') {
        this.ran.add(cell.id)
        const fixed = this.failed.delete(cell.id)
        this.add(`✅ “${title}” ran${took}${fixed ? ', fixed' : ''}`, at)
      }
      if (cell.state === 'error') {
        this.failed.add(cell.id)
        const why = friendlyError(cell.error?.message)
        this.add(`⚠️ “${title}” failed: ${why}`, at)
        notices.push(...this.notice(`error:${cell.id}`, `⚠️ A step failed: “${title}”\n${why}.\nSandworm usually fixes this and tries again. I'll tell you if it can't.`))
      }
    }
    return notices
  }

  round(round: number, of: number) {
    this.now = `⏳ Carrying on, round ${round} of ${of}`
    this.add(this.now)
  }

  // The lines under the picture
  status() {
    const counts = [
      this.added.size && `${this.added.size} cell${this.added.size > 1 ? 's' : ''} written`,
      this.ran.size && `${this.ran.size} ran`,
      this.failed.size && `${this.failed.size} failing`,
    ].filter(Boolean).join(', ')
    return counts ? `${this.now}\n<i>So far: ${counts}</i>` : this.now
  }

  log(question: string) {
    this.changed = false
    return [`📜 <b>Live updates</b>`, `<i>${escape(question)}</i>`, '', ...(this.lines.length ? this.lines : ['Starting…'])].join('\n')
  }
}
