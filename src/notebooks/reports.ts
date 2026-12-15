// Notebooks whose new results are sent to a chat. `once` is a single run someone started from Telegram.
import { Report, User } from '#root/db/entities.js'
import { db } from '#root/db/index.js'

export { Report }

const reports = () => db.getRepository(Report)

export function getReport(telegramId: number, notebookId: string) {
  return reports().findOneBy({ telegramId, notebookId })
}

// The workspace stays the one the report was made in
export async function saveReport(report: Report) {
  await reports()
    .createQueryBuilder()
    .insert()
    .values(report)
    .orUpdate(['title', 'last_run', 'once'], ['telegram_id', 'notebook_id'])
    .execute()
}

export async function removeReport(telegramId: number, notebookId: string) {
  await reports().delete({ telegramId, notebookId })
}

export async function reportedIds(telegramId: number) {
  const rows = await reports().find({ select: { notebookId: true }, where: { telegramId, once: false } })
  return new Set(rows.map(row => row.notebookId))
}

// Reports whose owner can still be reached
export function activeReports() {
  return reports()
    .createQueryBuilder('report')
    .leftJoin(User, 'owner', 'owner.telegramId = report.telegramId')
    .where('owner.blocked IS NOT TRUE')
    .getMany()
}
