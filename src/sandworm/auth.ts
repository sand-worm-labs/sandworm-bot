// Signing in to Sandworm, so the bot can act for a Telegram user: with their Telegram account by default,
// or with a Sandworm account they already have (OAuth 2.1 with PKCE).
import { Buffer } from 'node:buffer'
import { createHash, createHmac, randomBytes } from 'node:crypto'
import { config } from '#root/config.js'
import type { Account } from '#root/sandworm/store.js'
import { deleteAccount, getAccount, getClient, setAccount, setClient } from '#root/sandworm/store.js'

interface SignIn {
  telegramId: number
  verifier: string
  code?: string
  expiresAt: number
}

// Marks the /start parameter that finishes a sign-in
export const TICKET = 'in_'

class Refused extends Error {}

const redirectUri = new URL('callback', config.signInUrl.endsWith('/') ? config.signInUrl : `${config.signInUrl}/`).toString()
// Keyed by the state sent to Sandworm, then by the ticket handed back to Telegram
const waiting = new Map<string, SignIn>()
const random = () => randomBytes(32).toString('base64url')

async function post<T>(path: string, body: object): Promise<T> {
  const response = await fetch(new URL(`/api/oauth/${path}`, config.sandwormUrl), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  })
  if (response.status === 400)
    throw new Refused(`Sandworm refused ${path}`)
  if (!response.ok)
    throw new Error(`Sandworm ${response.status} for ${path}`)
  return response.json() as Promise<T>
}

// The bot's settings survive longer than the API's Redis cache can. Verify a saved id before using it, so a Redis reset
// cannot leave /login sending the browser to an authorization request for a client the API has forgotten.
async function clientExists(id: string) {
  const url = new URL('/api/oauth/authorize/context', config.sandwormUrl)
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: id,
    redirect_uri: redirectUri,
    code_challenge: createHash('sha256').update('telegram-oauth-client-check').digest('base64url'),
    code_challenge_method: 'S256',
    resource: config.sandwormMcpUrl,
  }).toString()
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) })
  if (response.ok)
    return true

  const problem = await response.json().catch(() => undefined) as { error_description?: string } | undefined
  if (response.status === 400 && problem?.error_description?.includes('Unknown client_id'))
    return false
  throw new Error(`Sandworm ${response.status} while checking the saved OAuth client: ${problem?.error_description ?? 'request failed'}`)
}

// The bot registers itself the first time, and again if its address changes
async function clientId() {
  const known = await getClient()
  if (known?.redirectUri === redirectUri && await clientExists(known.id))
    return known.id
  const client = await post<{ client_id: string }>('register', { client_name: 'Sandworm Telegram Bot', redirect_uris: [redirectUri] })
  await setClient({ id: client.client_id, redirectUri })
  return client.client_id
}

function take(key: string) {
  const signIn = waiting.get(key)
  waiting.delete(key)
  return signIn && signIn.expiresAt > Date.now() ? signIn : undefined
}

async function keep(telegramId: number, grant: object) {
  const tokens = await post<{ access_token: string, refresh_token: string, expires_in: number }>('token', grant)
  await setAccount(telegramId, {
    access: tokens.access_token,
    refresh: tokens.refresh_token,
    expiresAt: Date.now() + tokens.expires_in * 1000,
    via: 'sandworm',
  })
  return tokens.access_token
}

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

export async function signInLink(telegramId: number) {
  for (const [key, signIn] of waiting) {
    if (signIn.expiresAt < Date.now())
      waiting.delete(key)
  }
  const state = random()
  const verifier = random()
  const url = new URL('/api/oauth/authorize', config.sandwormUrl)
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: await clientId(),
    redirect_uri: redirectUri,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    resource: config.sandwormMcpUrl,
    state,
  }).toString()
  waiting.set(state, { telegramId, verifier, expiresAt: Date.now() + 10 * 60_000 })
  return url.toString()
}

// The browser came back from Sandworm. Nothing is signed in yet: whoever opened the page has to bring the ticket to Telegram.
export function receive(state: string, code: string) {
  const signIn = take(state)
  if (!signIn || signIn.code)
    return null
  const ticket = random()
  waiting.set(ticket, { ...signIn, code })
  return ticket
}

// Only the Telegram user who asked for the link can finish it, so a link sent to someone else gives the sender nothing
export async function finish(ticket: string, telegramId: number) {
  // Checked before it is used up, so a try from the wrong account does not spoil it for the right one
  if (waiting.get(ticket)?.telegramId !== telegramId)
    return false
  const signIn = take(ticket)
  if (!signIn?.code)
    return false
  try {
    await keep(telegramId, {
      grant_type: 'authorization_code',
      code: signIn.code,
      code_verifier: signIn.verifier,
      redirect_uri: redirectUri,
      client_id: await clientId(),
    })
    return true
  }
  catch (error) {
    if (error instanceof Refused)
      return false
    throw error
  }
}

// The browser has come back but the ticket has not reached Telegram yet
export function unfinished(telegramId: number) {
  return [...waiting.values()].some(signIn => signIn.code && signIn.telegramId === telegramId && signIn.expiresAt > Date.now())
}

export async function signOut(telegramId: number) {
  await deleteAccount(telegramId)
}

async function renew(telegramId: number, { refresh, via }: Account) {
  if (via === 'telegram')
    return signInWithTelegram({ id: telegramId })
  try {
    return await keep(telegramId, { grant_type: 'refresh_token', refresh_token: refresh })
  }
  catch (error) {
    if (!(error instanceof Refused))
      throw error
    await signOut(telegramId)
    return null
  }
}

// Background jobs and a command can ask at the same moment: they share one renewal
const renewing = new Map<number, Promise<string | null>>()

// A working access token, renewed when it has run out. Null means not signed in.
export async function accessToken(telegramId: number) {
  const account = await getAccount(telegramId)
  if (!account)
    return null
  if (Date.now() < account.expiresAt - 60_000)
    return account.access
  if (!renewing.has(telegramId))
    renewing.set(telegramId, renew(telegramId, account).finally(() => renewing.delete(telegramId)))
  return renewing.get(telegramId)!
}
