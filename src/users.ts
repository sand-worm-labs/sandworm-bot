// What the bot keeps about a Telegram user who is not necessarily signed in to Sandworm
import { db } from '#root/db.js'

interface User { timezone: string | null, workspaceId: string | null, blocked: boolean }

export function getUser(telegramId: number): User {
  const row = db.prepare('SELECT timezone, workspace_id, blocked FROM users WHERE telegram_id = ?').get(telegramId) as
    { timezone: string | null, workspace_id: string | null, blocked: number } | undefined
  return { timezone: row?.timezone ?? null, workspaceId: row?.workspace_id ?? null, blocked: Boolean(row?.blocked) }
}

export function updateUser(telegramId: number, change: { timezone?: string, workspaceId?: string, blocked?: boolean }) {
  const user = { ...getUser(telegramId), ...change }
  db.prepare(`INSERT INTO users (telegram_id, timezone, workspace_id, blocked) VALUES (?, ?, ?, ?)
    ON CONFLICT (telegram_id) DO UPDATE SET timezone = excluded.timezone, workspace_id = excluded.workspace_id, blocked = excluded.blocked`)
    .run(telegramId, user.timezone, user.workspaceId, user.blocked ? 1 : 0)
}

// A time zone the platform knows, spelled its own way ("america/new_york" is America/New_York); null when unknown
export function timeZoneNamed(zone: string) {
  try {
    return new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone
  }
  catch {
    return null
  }
}
