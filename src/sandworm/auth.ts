// Signing in to Sandworm (OAuth 2.1 with PKCE), so the bot can act for a Telegram user.
import { createHash, randomBytes } from 'node:crypto'
import { config } from '#root/config.js'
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

const redirectUri = new URL('/callback', config.signInUrl).toString()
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

// The bot registers itself the first time, and again if its address changes
async function clientId() {
  const known = getClient()
  if (known?.redirectUri === redirectUri)
    return known.id
  const client = await post<{ client_id: string }>('register', { client_name: 'Sandworm Telegram Bot', redirect_uris: [redirectUri] })
  setClient({ id: client.client_id, redirectUri })
  return client.client_id
}

function take(key: string) {
  const signIn = waiting.get(key)
  waiting.delete(key)
  return signIn && signIn.expiresAt > Date.now() ? signIn : undefined
}

async function keep(telegramId: number, grant: object) {
  const tokens = await post<{ access_token: string, refresh_token: string, expires_in: number }>('token', grant)
  setAccount(telegramId, {
    access: tokens.access_token,
    refresh: tokens.refresh_token,
    expiresAt: Date.now() + tokens.expires_in * 1000,
  })
  return tokens.access_token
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

export function signOut(telegramId: number) {
  deleteAccount(telegramId)
}

async function renew(telegramId: number, refresh: string) {
  try {
    return await keep(telegramId, { grant_type: 'refresh_token', refresh_token: refresh })
  }
  catch (error) {
    if (!(error instanceof Refused))
      throw error
    signOut(telegramId)
    return null
  }
}

// Background jobs and a command can ask at the same moment: they share one renewal
const renewing = new Map<number, Promise<string | null>>()

// A working access token, renewed when it has run out. Null means not signed in.
export async function accessToken(telegramId: number) {
  const account = getAccount(telegramId)
  if (!account)
    return null
  if (Date.now() < account.expiresAt - 60_000)
    return account.access
  if (!renewing.has(telegramId))
    renewing.set(telegramId, renew(telegramId, account.refresh).finally(() => renewing.delete(telegramId)))
  return renewing.get(telegramId)!
}
