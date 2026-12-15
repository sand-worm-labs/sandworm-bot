// Signing in to Sandworm, so the bot can act for a Telegram user. Everyone's Sandworm account comes with their Telegram:
// there is no other sign-in.
import { Buffer } from 'node:buffer'
import { createHash, createHmac } from 'node:crypto'
import { config } from '#root/config.js'
import { getAccount, setAccount } from '#root/sandworm/store.js'

export interface TelegramPerson {
  id: number
  first_name?: string
  last_name?: string
  username?: string
}

// Signed the way Telegram signs its login widget, with this bot's token, so Sandworm takes it as the person's Telegram sign-in.
// The same Telegram account always lands on the same Sandworm account, made the first time.
export async function signInWithTelegram({ id, first_name, last_name, username }: TelegramPerson) {
  const fields = { id, first_name, last_name, username, auth_date: Math.floor(Date.now() / 1000) }
  const checked = Object.entries(fields)
    .filter(([, value]) => value !== undefined)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n')
  const secret = createHash('sha256').update(config.botToken).digest()
  const hash = createHmac('sha256', secret).update(checked).digest('hex')

  const response = await fetch(new URL('/api/auth/telegram/login', config.sandwormUrl), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...fields, hash }),
    signal: AbortSignal.timeout(20_000),
  })
  if (!response.ok)
    throw new Error(`Sandworm ${response.status} for Telegram sign-in`)
  // The session comes back as cookies, as it does for the website
  const access = response.headers.getSetCookie()
    .map(cookie => cookie.match(/^access_token=([^;]+)/)?.[1])
    .find(Boolean)
  if (!access)
    throw new Error('Sandworm sent no session for the Telegram sign-in')
  const { exp } = JSON.parse(Buffer.from(access.split('.')[1], 'base64url').toString()) as { exp: number }
  // The bot can always sign in again, so it keeps no refresh token
  await setAccount(id, { access, refresh: '', expiresAt: exp * 1000, via: 'telegram' })
  return access
}

// Background jobs and a command can ask at the same moment: they share one sign-in
const renewing = new Map<number, Promise<string>>()

// A working access token, signed in again when it has run out. Null means Sandworm has not signed this person in yet.
// An account from the old browser sign-in moves to the Telegram one when its token runs out.
export async function accessToken(telegramId: number) {
  const account = await getAccount(telegramId)
  if (!account)
    return null
  if (Date.now() < account.expiresAt - 60_000)
    return account.access
  if (!renewing.has(telegramId))
    renewing.set(telegramId, signInWithTelegram({ id: telegramId }).finally(() => renewing.delete(telegramId)))
  return renewing.get(telegramId)!
}
