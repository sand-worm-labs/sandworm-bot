// What the bot keeps about a Telegram user who is not necessarily signed in to Sandworm
import { User } from '#root/db/entities.js'
import { db } from '#root/db/index.js'

type Settings = Omit<User, 'telegramId'>

const NEW_USER: Settings = { timezone: null, workspaceId: null, blocked: false, liveUpdates: false }

export async function getUser(telegramId: number): Promise<Settings> {
  return await db.getRepository(User).findOneBy({ telegramId }) ?? NEW_USER
}

// The user's time zone, in the shape the clock wants
export async function timeZoneOf(telegramId: number) {
  return (await getUser(telegramId)).timezone ?? undefined
}

export async function updateUser(telegramId: number, change: Partial<Settings>) {
  const { timezone, workspaceId, blocked, liveUpdates } = { ...await getUser(telegramId), ...change }
  await db.getRepository(User).upsert({ telegramId, timezone, workspaceId, blocked, liveUpdates }, ['telegramId'])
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
