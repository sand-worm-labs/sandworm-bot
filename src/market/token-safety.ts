// The same checklist as the "Is this token safe?" notebook: change both together until the score lives in Sandworm.
import { coingecko } from '#root/market/coingecko.js'

export const NETWORKS: Record<string, string> = { solana: 'Solana', base: 'Base', eth: 'Ethereum', bsc: 'BNB' }

export type Status = 'pass' | 'warn' | 'fail' | 'unknown'
export interface Check { title: string, status: Status, found: string, points: number }
export interface Match { network: string, address: string, symbol: string, volume: number }

interface Flow { buys: number, sells: number, buyers: number, sellers: number }
export interface Pool {
  attributes: {
    address: string
    pool_created_at: string | null
    reserve_in_usd: string | null
    volume_usd?: { h24?: string }
    price_change_percentage?: { h24?: string }
    transactions?: { h24?: Partial<Flow> }
  }
  relationships: { base_token: { data: { id: string } } }
}
interface Info {
  name: string
  symbol: string
  is_honeypot: unknown
  mint_authority: unknown
  freeze_authority: unknown
  developer_holding_percentage: string | null
  holders: { count: number | null, distribution_percentage: { top_10?: string } | null } | null
}
interface Token {
  price_usd: string | null
  total_reserve_in_usd: string | null
  market_cap_usd: string | null
  fdv_usd: string | null
  volume_usd?: { h24?: string }
}
export interface Search {
  data: Pool[]
  included?: { id: string, attributes: { symbol: string } }[]
}

function num(value: unknown): number | null {
  if (value === null || value === undefined || value === '')
    return null
  return Number.isFinite(Number(value)) ? Number(value) : null
}

export function money(value: number | null): string {
  if (value === null)
    return 'not reported'
  const units: [number, string][] = [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']]
  const unit = units.find(([limit]) => Math.abs(value) >= limit)
  return unit ? `$${(value / unit[0]).toFixed(1)}${unit[1]}` : `$${value.toFixed(0)}`
}

// A yes/no fact. CoinGecko says "no" on some fields and false on others; anything else is unknown.
function yesNo(title: string, value: unknown, yes: string, no: string, points: number): Check {
  const answer = String(value).toLowerCase()
  if (answer === 'no' || answer === 'false')
    return { title, status: 'pass', found: no, points: 0 }
  if (answer === 'yes' || answer === 'true')
    return { title, status: 'fail', found: yes, points }
  return { title, status: 'unknown', found: 'not reported', points: 0 }
}

function graded(title: string, value: number | null, say: (value: number) => string, grade: (value: number) => [Status, number]): Check {
  if (value === null)
    return { title, status: 'unknown', found: 'not reported', points: 0 }
  const [status, points] = grade(value)
  return { title, status, found: say(value), points }
}

function tradeCheck({ buys, sells, buyers, sellers }: Flow): Check {
  const title = 'Buyers and sellers'
  if (buys + sells === 0)
    return { title, status: 'unknown', found: 'no trades in 24h', points: 0 }
  if (sells === 0 && buys > 20)
    return { title, status: 'fail', found: `${buys} buys, not one sale`, points: 40 }
  const isLeaving = sellers > 2 * Math.max(buyers, 1)
  return { title, status: isLeaving ? 'warn' : 'pass', found: `${buyers} buying, ${sellers} selling today`, points: isLeaving ? 8 : 0 }
}

export function judge(checks: Check[]): { score: number | null, verdict: string } {
  const score = Math.max(0, 100 - checks.reduce((sum, check) => sum + check.points, 0))
  if (checks.some(check => check.status === 'fail' && check.points >= 40))
    return { score: Math.min(score, 20), verdict: 'Dangerous' }
  // Bad news stands even with gaps. A good score has to be earned on most of the checks.
  const known = checks.filter(check => check.status !== 'unknown').length
  if (known < checks.length * 0.6 && score >= 60)
    return { score: null, verdict: 'Not enough data' }
  const verdict = score >= 80 ? 'Looks sound' : score >= 60 ? 'Be careful' : score >= 35 ? 'Risky' : 'Dangerous'
  return { score, verdict }
}

export async function examine(network: string, address: string) {
  const token = `networks/${network}/tokens/${address}`
  const [{ data: { attributes: info } }, { data: { attributes: market } }, { data: pools }] = await Promise.all([
    coingecko<{ data: { attributes: Info } }>(`${token}/info`),
    coingecko<{ data: { attributes: Token } }>(token),
    coingecko<{ data: Pool[] }>(`${token}/pools`),
  ])

  // The deepest pool that prices this token, not the other side of the pair
  const own = pools.filter(pool => pool.relationships.base_token.data.id.toLowerCase().endsWith(address.toLowerCase()))
  const byDepth = [...(own.length ? own : pools)].sort((a, b) => Number(b.attributes.reserve_in_usd) - Number(a.attributes.reserve_in_usd))
  const main = byDepth.at(0)
  const change = own.length ? num(main?.attributes.price_change_percentage?.h24) : null

  const pooled = pools.reduce((sum, pool) => sum + Number(pool.attributes.reserve_in_usd ?? 0), 0)
  const liquidity = num(market.total_reserve_in_usd) ?? (pooled || null)

  const created = pools.map(pool => Date.parse(pool.attributes.pool_created_at ?? '')).filter(Number.isFinite)
  const ageDays = created.length ? (Date.now() - Math.min(...created)) / 86_400_000 : null

  const flow: Flow = { buys: 0, sells: 0, buyers: 0, sellers: 0 }
  for (const pool of pools) {
    for (const key of Object.keys(flow) as (keyof Flow)[])
      flow[key] += pool.attributes.transactions?.h24?.[key] ?? 0
  }

  const solanaOnly = [
    yesNo('Printing more', info.mint_authority, 'someone can mint more', 'supply is locked', 25),
    yesNo('Freezing', info.freeze_authority, 'someone can freeze wallets', 'nobody can freeze wallets', 25),
  ]
  const checks: Check[] = [
    yesNo('Selling', info.is_honeypot, 'flagged as a honeypot', 'not flagged as a honeypot', 60),
    ...(network === 'solana' ? solanaOnly : []),
    graded('Top 10 wallets', num(info.holders?.distribution_percentage?.top_10), v => `hold ${v.toFixed(0)}%`, v => v > 50 ? ['fail', 20] : v > 30 ? ['warn', 10] : ['pass', 0]),
    graded('Developer', num(info.developer_holding_percentage), v => `holds ${v.toFixed(1)}%`, v => v > 20 ? ['fail', 20] : v > 5 ? ['warn', 10] : ['pass', 0]),
    graded('Liquidity', liquidity, v => `${money(v)} in pools`, v => v < 1000 ? ['fail', 40] : v < 10_000 ? ['fail', 25] : v < 100_000 ? ['warn', 10] : ['pass', 0]),
    graded('Age', ageDays, v => v < 1 ? 'less than a day old' : `trading for ${Math.floor(v)}+ days`, v => v < 1 ? ['fail', 15] : v < 7 ? ['warn', 8] : ['pass', 0]),
    graded('Price today', change, v => `${v >= 0 ? 'up' : 'down'} ${Math.abs(v).toFixed(0)}% in 24h`, v => v < -70 ? ['fail', 20] : v < -30 ? ['warn', 8] : ['pass', 0]),
    tradeCheck(flow),
    graded('Holders', num(info.holders?.count), v => `${v.toLocaleString('en-US')} wallets`, v => v < 200 ? ['fail', 10] : v < 1000 ? ['warn', 5] : ['pass', 0]),
  ]

  return {
    ...judge(checks),
    network,
    address,
    name: info.name,
    symbol: info.symbol,
    pool: main?.attributes.address,
    price: num(market.price_usd),
    change,
    liquidity,
    volume: num(market.volume_usd?.h24),
    marketCap: num(market.market_cap_usd) ?? num(market.fdv_usd),
    checks,
  }
}

// The tokens that answer to a name or address, most traded first. Not by liquidity: a scam can fake billions of it.
export async function find(query: string): Promise<Match[]> {
  const { data, included = [] } = await coingecko<Search>('search/pools', { query, include: 'base_token' })
  const symbols = new Map(included.map(token => [token.id, token.attributes.symbol]))
  const found = new Map<string, Match>()
  for (const pool of data) {
    const { id } = pool.relationships.base_token.data
    const network = id.slice(0, id.indexOf('_'))
    if (!NETWORKS[network])
      continue
    const traded = (found.get(id)?.volume ?? 0) + Number(pool.attributes.volume_usd?.h24 ?? 0)
    found.set(id, { network, address: id.slice(network.length + 1), symbol: symbols.get(id) ?? '?', volume: traded })
  }
  return [...found.values()].sort((a, b) => b.volume - a.volume).slice(0, 5)
}
