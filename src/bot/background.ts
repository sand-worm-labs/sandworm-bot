// Everything the bot does on its own: following research, alerts and notebook reports
import type { Api } from 'grammy'
import { runAlerts } from '#root/bot/features/alerts.js'
import { runReports, stopFollowing } from '#root/bot/features/notebooks.js'
import { pauseResearch, resumeResearch } from '#root/bot/features/research.js'
import { stopJobs } from '#root/jobs.js'

export async function startBackground(api: Api) {
  await resumeResearch(api)
  runAlerts(api)
  runReports(api)
}

export function stopBackground() {
  pauseResearch()
  stopFollowing()
  stopJobs()
}
