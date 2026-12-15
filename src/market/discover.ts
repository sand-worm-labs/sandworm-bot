import type { Search } from '#root/market/token-safety.js'
import { coingecko } from '#root/market/coingecko.js'

// A launch only counts once there is money in it: seconds-old pools show nothing at all
const LISTS = {
  trending: { path: 'networks/solana/trending_pools', params: {} },
  new: { path: 'pools/megafilter', params: { networks: 'solana', pool_created_hour_max: '24', reserve_in_usd_min: '10000', sort: 'h24_volume_usd_desc' } },
}

export type ListKind = keyof typeof LISTS

// Five different tokens: what is trending on Solana, or today's launches traded the most
export async function listTokens(kind: ListKind) {
  const { path, params } = LISTS[kind]
  const { data, included = [] } = await coingecko<Search>(path, { ...params, include: 'base_token' })
  const symbols = new Map(included.map(token => [token.id, token.attributes.symbol]))
  const tokens = data.map(({ attributes, relationships }) => ({
    address: relationships.base_token.data.id.slice('solana_'.length),
    symbol: symbols.get(relationships.base_token.data.id) ?? '?',
    change: Number(attributes.price_change_percentage?.h24 ?? 0),
    volume: Number(attributes.volume_usd?.h24 ?? 0),
    liquidity: Number(attributes.reserve_in_usd ?? 0),
    hoursOld: Math.max(1, Math.round((Date.now() - Date.parse(attributes.pool_created_at ?? '')) / 3_600_000)),
  }))
  return [...new Map(tokens.map(token => [token.address, token])).values()].slice(0, 5)
}
