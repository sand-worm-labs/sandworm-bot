import { config } from '#root/config.js'

// CoinGecko's on-chain API with our own key, for now. The bot will ask Sandworm instead once it is connected.
export async function coingecko<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const url = `https://pro-api.coingecko.com/api/v3/onchain/${path}?${new URLSearchParams(params)}`
  const response = await fetch(url, {
    headers: { 'x-cg-pro-api-key': config.coingeckoApiKey },
    signal: AbortSignal.timeout(20_000),
  })
  if (!response.ok)
    throw new Error(`CoinGecko ${response.status} for ${path}`)
  return await response.json() as T
}
