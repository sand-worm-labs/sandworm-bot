// Everything the bot does on its own: following research, alerts and notebook reports
import type { Api } from 'grammy'
import { runAlerts } from '#root/bot/workers/alerts.js'
import { runReports, stopFollowing } from '#root/bot/workers/reports.js'
import { pauseResearch, resumeResearch } from '#root/bot/workers/research.js'
import { stopJobs } from '#root/jobs.js'

export async function startWorkers(api: Api) {
  await resumeResearch(api)
  runAlerts(api)
  runReports(api)
}

export function stopWorkers() {
  pauseResearch()
  stopFollowing()
  stopJobs()
}
