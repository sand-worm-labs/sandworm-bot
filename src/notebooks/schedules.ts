// The schedules a person can pick in Telegram, and a plain description of any schedule
import type { Schedule } from '#root/notebooks/api.js'

export const CHOICES: Record<string, { label: string, cron: string }> = {
  h: { label: 'Every hour', cron: '0 * * * *' },
  d06: { label: '06:00', cron: '0 6 * * *' },
  d09: { label: '09:00', cron: '0 9 * * *' },
  d12: { label: '12:00', cron: '0 12 * * *' },
  d18: { label: '18:00', cron: '0 18 * * *' },
  w09: { label: 'Mondays 09:00', cron: '0 9 * * 1' },
}

const pad = (value: string) => value.padStart(2, '0')

export function describeSchedule(schedule: Schedule) {
  const zone = schedule.timezone ?? 'UTC'
  const [minute, hour, day, month, weekday] = (schedule.cron ?? '').split(' ')
  if (minute === '0' && hour === '*')
    return 'every hour'
  const time = /^\d+$/.test(hour) && /^\d+$/.test(minute) ? `${pad(hour)}:${pad(minute)} (${zone})` : null
  if (time && day === '*' && month === '*' && weekday === '*')
    return `every day at ${time}`
  if (time && day === '*' && month === '*' && weekday === '1')
    return `every Monday at ${time}`
  return 'on a schedule set in Sandworm'
}

// Common zones to tap; any other can be typed
export const ZONES = ['UTC', 'Africa/Lagos', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Los_Angeles', 'Asia/Dubai', 'Asia/Singapore', 'Asia/Tokyo']
