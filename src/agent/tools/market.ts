// What the agent reads about coins and tokens. Two views of the market: CoinGecko's coins (listed across exchanges, with
// rankings) and on-chain pools (any token trading on a DEX, with its trades and holders), plus DexScreener's links and
// short-term moves.
import type { Turn } from '#root/agent/tools/tool.js'
import { tool } from '#root/agent/tools/tool.js'
import { coingecko, coingeckoCoins } from '#root/market/coingecko.js'
import { listTokens } from '#root/market/discover.js'
import { examine, find, NETWORKS } from '#root/market/token-safety.js'
import { z } from 'zod'

const DEXSCREENER_URL = 'https://api.dexscreener.com'
const DEXSCREENER_TIMEOUT_MS = 15_000
const DESCRIPTION_CHARS = 600
// A chart is cut to about this many points, which shows its shape without costing much to read
const CHART_POINTS = 40
const TOP_COINS = 1000

const network = z.enum(Object.keys(NETWORKS) as [string, ...string[]]).describe('The chain: solana, base, eth or bsc')
const address = z.string().min(20).describe('The token or pool address on that chain')

const num = (value: unknown) => (value === null || value === undefined || value === '' ? null : Number(value))

// Every nth point, always with the last
function thin<T>(points: T[]) {
  const step = Math.max(1, Math.ceil(points.length / CHART_POINTS))
  return points.filter((_, index) => index % step === 0 || index === points.length - 1)
}

async function dexscreener<T>(path: string): Promise<T> {
  const response = await fetch(`${DEXSCREENER_URL}${path}`, { signal: AbortSignal.timeout(DEXSCREENER_TIMEOUT_MS) })
  if (!response.ok)
    throw new Error(`DexScreener ${response.status}`)
  return await response.json() as T
}

interface CoinSearch { coins: { id: string, name: string, symbol: string, market_cap_rank: number | null }[] }
interface Coin {
  id: string
  name: string
  symbol: string
  categories: string[]
  description: { en?: string }
  links: { homepage: string[], twitter_screen_name: string | null }
  platforms: Record<string, string>
  market_cap_rank: number | null
  market_data: Record<string, any>
}
interface Mover { id: string, symbol: string, name: string, market_cap_rank: number | null, usd: number, usd_24h_vol: number, [change: string]: unknown }
interface Trade { attributes: { kind: string, volume_in_usd: string, tx_from_address: string, block_timestamp: string, price_to_in_usd?: string, price_from_in_usd?: string } }
interface Holder { address: string, label: string | null, percentage: string, value: string }

function coinFacts({ id, name, symbol, categories, description, links, platforms, market_cap_rank, market_data: m }: Coin) {
  return {
    id,
    name,
    symbol,
    rank: market_cap_rank,
    categories,
    price: m.current_price?.usd,
    change: { '1h': m.price_change_percentage_1h_in_currency?.usd, '24h': m.price_change_percentage_24h, '7d': m.price_change_percentage_7d, '30d': m.price_change_percentage_30d },
    marketCap: m.market_cap?.usd,
    fullyDiluted: m.fully_diluted_valuation?.usd,
    volume24h: m.total_volume?.usd,
    allTimeHigh: { price: m.ath?.usd, date: m.ath_date?.usd },
    supply: { circulating: m.circulating_supply, total: m.total_supply, max: m.max_supply },
    contracts: platforms,
    website: links.homepage.find(Boolean),
    x: links.twitter_screen_name ? `https://x.com/${links.twitter_screen_name}` : null,
    about: description.en?.replace(/<[^>]+>/g, '').slice(0, DESCRIPTION_CHARS),
  }
}

export function marketTools(turn: Turn) {
  return {
    find_token: tool(turn, {
      id: 'find_token',
      description: 'Find what a name, symbol or address could mean. Gives listed coins (CoinGecko ids, by market cap rank) and tokens trading on DEXes (chain + address, by 24h volume). Many tokens share a symbol: when more than one could be meant, ask which, naming them.',
      input: z.object({ query: z.string().min(1) }),
      run: async ({ query }) => {
        const [listed, onChain] = await Promise.all([
          coingeckoCoins<CoinSearch>('search', { query }),
          find(query),
        ])
        return {
          listedCoins: listed.coins.slice(0, 6).map(({ id, name, symbol, market_cap_rank }) => ({ id, name, symbol, rank: market_cap_rank })),
          dexTokens: onChain.map(match => ({ ...match, volume24h: match.volume })),
        }
      },
    }),

    coin: tool(turn, {
      id: 'coin',
      description: 'A listed coin by its CoinGecko id: price, moves over 1h/24h/7d/30d, market cap, volume, supply, all-time high, categories, contract addresses, website and X account.',
      input: z.object({ id: z.string().min(1) }),
      run: async ({ id }) => coinFacts(await coingeckoCoins<Coin>(`coins/${id}`, { localization: 'false', tickers: 'false', community_data: 'false', developer_data: 'false' })),
    }),

    coin_chart: tool(turn, {
      id: 'coin_chart',
      description: 'A listed coin\'s price and volume over the last days (1 to 90), to see when a move started and whether volume came with it.',
      input: z.object({ id: z.string().min(1), days: z.number().int().min(1).max(90) }),
      run: async ({ id, days }) => {
        const { prices, total_volumes } = await coingeckoCoins<{ prices: number[][], total_volumes: number[][] }>(`coins/${id}/market_chart`, { vs_currency: 'usd', days: String(days) })
        const volumes = new Map(total_volumes.map(([at, volume]) => [at, volume]))
        return thin(prices).map(([at, price]) => ({ time: new Date(at).toISOString().slice(0, 16), price, volume: volumes.get(at) }))
      },
    }),

    top_movers: tool(turn, {
      id: 'top_movers',
      description: `The biggest gainers and losers among the top ${TOP_COINS} listed coins over 1h, 24h or 7d.`,
      input: z.object({ period: z.enum(['1h', '24h', '7d']) }),
      run: async ({ period }) => {
        const body = await coingeckoCoins<{ top_gainers: Mover[], top_losers: Mover[] }>('coins/top_gainers_losers', { vs_currency: 'usd', duration: period, top_coins: String(TOP_COINS) })
        const brief = (coin: Mover) => ({ id: coin.id, symbol: coin.symbol, name: coin.name, rank: coin.market_cap_rank, price: coin.usd, change: coin[`usd_${period}_change`], volume24h: coin.usd_24h_vol })
        return { gainers: body.top_gainers.slice(0, 10).map(brief), losers: body.top_losers.slice(0, 10).map(brief) }
      },
    }),

    trending: tool(turn, {
      id: 'trending',
      description: 'What is trending now: the most searched listed coins and categories on CoinGecko, the trending Solana pools, and today\'s most traded Solana launches.',
      input: z.object({}),
      run: async () => {
        const [searched, pools, launches] = await Promise.all([
          coingeckoCoins<{ coins: { item: { id: string, symbol: string, name: string, market_cap_rank: number | null, data?: { price_change_percentage_24h?: { usd?: number } } } }[], categories: { name: string }[] }>('search/trending'),
          listTokens('trending'),
          listTokens('new'),
        ])
        return {
          mostSearched: searched.coins.map(({ item }) => ({ id: item.id, symbol: item.symbol, name: item.name, rank: item.market_cap_rank, change24h: item.data?.price_change_percentage_24h?.usd })),
          categories: searched.categories.map(category => category.name),
          solanaTrending: pools,
          solanaLaunches: launches,
        }
      },
    }),

    market_overview: tool(turn, {
      id: 'market_overview',
      description: 'The whole crypto market: total market cap and its 24h change, volume, and Bitcoin and Ether dominance.',
      input: z.object({}),
      run: async () => {
        const { data } = await coingeckoCoins<{ data: Record<string, any> }>('global')
        return {
          marketCap: data.total_market_cap?.usd,
          change24h: data.market_cap_change_percentage_24h_usd,
          volume24h: data.total_volume?.usd,
          dominance: { btc: data.market_cap_percentage?.btc, eth: data.market_cap_percentage?.eth },
        }
      },
    }),

    token_check: tool(turn, {
      id: 'token_check',
      description: 'A DEX token\'s safety checklist and market: score, verdict, each check (holders, liquidity, age, minting, freezing, honeypot, developer), price, 24h change, liquidity, volume, market cap and its main pool. A checklist, not advice.',
      input: z.object({ network, address }),
      run: async ({ network, address }) => {
        const report = await examine(network, address)
        return { ...report, checks: report.checks.map(({ title, status, found }) => ({ title, status, found })) }
      },
    }),

    pool_candles: tool(turn, {
      id: 'pool_candles',
      description: 'A DEX pool\'s price candles (open, high, low, close, volume in dollars), by minute, hour or day, newest last. Use the pool from token_check.',
      input: z.object({ network, pool: address, timeframe: z.enum(['minute', 'hour', 'day']), count: z.number().int().min(5).max(100) }),
      run: async ({ network, pool, timeframe, count }) => {
        const aggregate = timeframe === 'minute' ? '15' : '1'
        const { data } = await coingecko<{ data: { attributes: { ohlcv_list: number[][] } } }>(`networks/${network}/pools/${pool}/ohlcv/${timeframe}`, { aggregate, limit: String(count), currency: 'usd' })
        return data.attributes.ohlcv_list.reverse().map(([at, open, high, low, close, volume]) => ({ time: new Date(at * 1000).toISOString().slice(0, 16), open, high, low, close, volume }))
      },
    }),

    big_trades: tool(turn, {
      id: 'big_trades',
      description: 'A DEX pool\'s latest trades over a dollar size, in the last day: who bought or sold, how much and when. Shows whether a move came from a few wallets.',
      input: z.object({ network, pool: address, minUsd: z.number().min(0) }),
      run: async ({ network, pool, minUsd }) => {
        const { data } = await coingecko<{ data: Trade[] }>(`networks/${network}/pools/${pool}/trades`, { trade_volume_in_usd_greater_than: String(minUsd) })
        return data.slice(0, 40).map(({ attributes: a }) => ({ side: a.kind, usd: num(a.volume_in_usd), wallet: a.tx_from_address, time: a.block_timestamp }))
      },
    }),

    top_holders: tool(turn, {
      id: 'top_holders',
      description: 'A DEX token\'s biggest holders: their wallets, labels where known (exchanges, pools), share of supply and dollar value.',
      input: z.object({ network, address }),
      run: async ({ network, address }) => {
        const { data } = await coingecko<{ data: { attributes: { holders: Holder[] } } }>(`networks/${network}/tokens/${address}/top_holders`)
        return data.attributes.holders.slice(0, 20).map(holder => ({ wallet: holder.address, label: holder.label, share: num(holder.percentage), usd: num(holder.value) }))
      },
    }),

    dex_pairs: tool(turn, {
      id: 'dex_pairs',
      description: 'DexScreener\'s pairs for a token address or a search: price moves over 5m, 1h, 6h and 24h, buys and sells in each, liquidity, and the token\'s website and socials.',
      input: z.object({ query: z.string().min(1).describe('A token address, or words to search') }),
      run: async ({ query }) => {
        const { pairs } = await dexscreener<{ pairs: Record<string, any>[] | null }>(`/latest/dex/search?q=${encodeURIComponent(query)}`)
        return (pairs ?? []).slice(0, 5).map(pair => ({
          chain: pair.chainId,
          dex: pair.dexId,
          pair: pair.pairAddress,
          token: { address: pair.baseToken?.address, symbol: pair.baseToken?.symbol, name: pair.baseToken?.name },
          price: num(pair.priceUsd),
          change: pair.priceChange,
          trades: pair.txns,
          volume: pair.volume,
          liquidity: pair.liquidity?.usd,
          marketCap: pair.marketCap,
          created: pair.pairCreatedAt ? new Date(pair.pairCreatedAt).toISOString().slice(0, 10) : null,
          links: [...(pair.info?.websites ?? []).map((site: { url: string }) => site.url), ...(pair.info?.socials ?? []).map((social: { url: string }) => social.url)],
        }))
      },
    }),
  }
}
