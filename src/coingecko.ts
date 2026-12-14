import { setTimeout as wait } from 'node:timers/promises'
import { config } from '#root/config.js'

// The Analyst plan allows 500 calls a minute. Alerts, wallets and checks share them, so calls are spaced to stay well under.
const SPACING_MS = 150
let nextSlot = 0

async function slot() {
  const at = Math.max(Date.now(), nextSlot)
  nextSlot = at + SPACING_MS
  await wait(Math.max(0, at - Date.now()))
}

export class CoinGeckoError extends Error {
  constructor(readonly status: number, path: string) {
    super(`CoinGecko ${status} for ${path}`)
  }
}

// CoinGecko's on-chain API with our key. A busy or failing answer is tried again a few times.
export async function coingecko<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const url = `https://pro-api.coingecko.com/api/v3/onchain/${path}?${new URLSearchParams(params)}`
  for (let attempt = 0; ; attempt++) {
    await slot()
    const response = await fetch(url, {
      headers: { 'x-cg-pro-api-key': config.coingeckoApiKey },
      signal: AbortSignal.timeout(20_000),
    })
    if (response.ok)
      return await response.json() as T
    const retry = response.status === 429 || response.status >= 500
    if (!retry || attempt === 3)
      throw new CoinGeckoError(response.status, path)
    await wait(1000 * 2 ** attempt)
  }
}
