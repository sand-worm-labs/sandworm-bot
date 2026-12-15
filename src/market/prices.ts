// Token facts from CoinGecko for many tokens at once, and a token's price at an earlier hour
import { coingecko } from '#root/market/coingecko.js'

export interface TokenInfo { symbol: string, name: string, price: number | null, liquidity: number | null, pool: string | null }

interface Multi {
  data: {
    attributes: { address: string, symbol: string, name: string, price_usd: string | null, total_reserve_in_usd: string | null }
    relationships?: { top_pools?: { data: { id: string }[] } }
  }[]
}

const num = (value: string | null) => (value === null || value === '' ? null : Number(value))
const facts = new Map<string, { at: number, info: TokenInfo | null }>()

// Known for a minute. Tokens CoinGecko does not track come back missing.
export async function tokenInfo(network: string, addresses: string[]) {
  const wanted = [...new Set(addresses)]
  const stale = wanted.filter(address => (facts.get(`${network}:${address}`)?.at ?? 0) < Date.now() - 60_000)
  for (let start = 0; start < stale.length; start += 30) {
    const chunk = stale.slice(start, start + 30)
    const { data } = await coingecko<Multi>(`networks/${network}/tokens/multi/${chunk.join(',')}`, { include: 'top_pools' })
    const found = new Map(data.map(token => [token.attributes.address, token]))
    for (const address of chunk) {
      const token = found.get(address)
      const pool = token?.relationships?.top_pools?.data[0]?.id
      facts.set(`${network}:${address}`, {
        at: Date.now(),
        info: token
          ? {
              symbol: token.attributes.symbol,
              name: token.attributes.name,
              price: num(token.attributes.price_usd),
              liquidity: num(token.attributes.total_reserve_in_usd),
              pool: pool ? pool.slice(pool.indexOf('_') + 1) : null,
            }
          : null,
      })
    }
  }
  const result = new Map<string, TokenInfo>()
  for (const address of wanted) {
    const info = facts.get(`${network}:${address}`)?.info
    if (info)
      result.set(address, info)
  }
  return result
}

const history = new Map<string, { at: number, candles: Promise<number[][]> }>()

// The token's closing price in dollars, in this pool, for the hour that held `unixSeconds`. Hourly candles go back about 41 days.
export async function priceAt(network: string, pool: string, token: string, unixSeconds: number) {
  const key = `${network}:${pool}:${token}`
  const cached = history.get(key)
  if (!cached || cached.at < Date.now() - 30 * 60_000) {
    const candles = coingecko<{ data: { attributes: { ohlcv_list: number[][] } } }>(
      `networks/${network}/pools/${pool}/ohlcv/hour`,
      { limit: '1000', currency: 'usd', token },
    ).then(body => body.data.attributes.ohlcv_list)
    history.set(key, { at: Date.now(), candles })
    candles.catch(() => history.delete(key))
  }
  // Newest first: the first candle that opened at or before the moment
  const candle = (await history.get(key)!.candles).find(([opened]) => opened <= unixSeconds)
  return candle && unixSeconds - candle[0] < 3 * 3600 ? candle[4] : null
}
