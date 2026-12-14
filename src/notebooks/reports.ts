// Notebooks whose new results are sent to a chat. `once` is a single run someone started from Telegram.
import { db } from '#root/db.js'

export interface Report { telegramId: number, workspaceId: string, notebookId: string, title: string, lastRun: string | null, once: boolean }

interface Row { telegram_id: number, workspace_id: string, notebook_id: string, title: string, last_run: string | null, once: number }

function read(row: Row): Report {
  return {
    telegramId: row.telegram_id,
    workspaceId: row.workspace_id,
    notebookId: row.notebook_id,
    title: row.title,
    lastRun: row.last_run,
    once: Boolean(row.once),
  }
}

export function getReport(telegramId: number, notebookId: string) {
  const row = db.prepare('SELECT * FROM reports WHERE telegram_id = ? AND notebook_id = ?').get(telegramId, notebookId) as Row | undefined
  return row && read(row)
}

export function saveReport(report: Report) {
  db.prepare(`INSERT INTO reports (telegram_id, workspace_id, notebook_id, title, last_run, once) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (telegram_id, notebook_id) DO UPDATE SET title = excluded.title, last_run = excluded.last_run, once = excluded.once`)
    .run(report.telegramId, report.workspaceId, report.notebookId, report.title, report.lastRun, report.once ? 1 : 0)
}

export function removeReport(telegramId: number, notebookId: string) {
  db.prepare('DELETE FROM reports WHERE telegram_id = ? AND notebook_id = ?').run(telegramId, notebookId)
}

export function reportedIds(telegramId: number) {
  return new Set((db.prepare('SELECT notebook_id FROM reports WHERE telegram_id = ? AND once = 0').all(telegramId) as { notebook_id: string }[]).map(row => row.notebook_id))
}

// Reports whose owner can still be reached
export function activeReports() {
  return (db.prepare(`SELECT reports.* FROM reports LEFT JOIN users ON users.telegram_id = reports.telegram_id
    WHERE COALESCE(users.blocked, 0) = 0`).all() as unknown as Row[]).map(read)
}
