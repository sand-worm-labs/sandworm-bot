// Looks for what watches listen for and hands each finding to `onEvent`. Knows nothing about Telegram.
import type { Fired, Watch } from '#root/alerts/watches.js'
import type { PricedTrade } from '#root/wallet/report.js'
import { HOLDER_MIN_USD } from '#root/alerts/rules.js'
import { liquidityPulled, priceMove, shouldFire } from '#root/alerts/signals.js'
import { activeWatches, setCursor, setFired, setPool } from '#root/alerts/watches.js'
import { config } from '#root/config.js'
import { Sample, Seen } from '#root/db/entities.js'
import { db, firstSight } from '#root/db/index.js'
import { every } from '#root/jobs.js'
import { logger } from '#root/logger.js'
import { coingecko } from '#root/market/coingecko.js'
import { movements, SOL } from '#root/wallet/solana.js'
import { price, tradesOf } from '#root/wallet/trades.js'
import { LessThan, MoreThan } from 'typeorm'

export interface Holder { rank: number, share: number }

export type AlertEvent =
  | { rule: 'fall' | 'jump', size: number, from: number, to: number, liquidity: number | null, history: number[] }
  | { rule: 'drain', size: number, from: number, to: number, history: number[] }
  | { rule: 'sell', usd: number, amount: number, seller: string, tx: string, time: number, big: boolean, holder?: Holder }
  | { rule: 'trade', trades: PricedTrade[], tx: string, time: number }

type OnEvent = (watch: Watch, event: AlertEvent) => Promise<void>

const HOUR = 3_600_000
// Enough for the hour's window, with room for a slow round
const KEEP_SAMPLES = 2 * HOUR
// One busy token or wallet should not flood a chat in one round
const MAX_EVENTS = 5

const muted = (watch: Watch) => watch.mutedUntil > Date.now()

// One token or wallet failing is logged and the round goes on
async function each<T>(items: Iterable<T>, name: (item: T) => string, work: (item: T) => Promise<void>) {
  for (const item of items) {
    try {
      await work(item)
    }
    catch (error) {
      logger.warn({ msg: `Alert check failed for ${name(item)}`, err: error })
    }
  }
}

async function fire(watch: Watch, onEvent: OnEvent, event: AlertEvent, fired?: Fired) {
  await onEvent(watch, event)
  if (fired) {
    watch.fired[event.rule as keyof Watch['fired']] = fired
    await setFired(watch.id, watch.fired)
  }
}

interface Prices { data: { attributes: { token_prices: Record<string, string | null>, total_reserve_in_usd?: Record<string, string | null> } } }

// Every token anyone watches is sampled, muted or not, so a window is whole when the mute ends
async function sampleTokens(onEvent: OnEvent) {
  const watches = await activeWatches('token')
  const at = Date.now()
  const samples = db.getRepository(Sample)
  await each(Map.groupBy(watches, watch => watch.network), ([network]) => network, async ([network, list]) => {
    const addresses = [...new Set(list.map(watch => watch.address))]
    for (let start = 0; start < addresses.length; start += 100) {
      const chunk = addresses.slice(start, start + 100)
      const { data } = await coingecko<Prices>(`simple/networks/${network}/token_price/${chunk.join(',')}`, { include_total_reserve_in_usd: 'true' })
      // EVM addresses come back in lower case
      const pick = (values: Record<string, string | null> | undefined, address: string) => {
        const value = values?.[address] ?? values?.[address.toLowerCase()]
        return value ? Number(value) : null
      }
      await samples.insert(chunk.map(address =>
        ({ network, address, at, price: pick(data.attributes.token_prices, address), liquidity: pick(data.attributes.total_reserve_in_usd, address) })))
    }
  })
  await samples.delete({ at: LessThan(at - KEEP_SAMPLES) })

  for (const watch of watches) {
    const { fall, jump, drain } = watch.rules
    if (muted(watch) || (fall === undefined && jump === undefined && drain === undefined))
      continue
    const history = await samples.find({ where: { network: watch.network, address: watch.address, at: MoreThan(at - HOUR) }, order: { at: 'ASC' } })
    const now = history.at(-1)
    if (!now || now.at !== at)
      continue
    const before = history.slice(0, -1)
    const prices = history.flatMap(sample => sample.price ?? [])
    const depths = history.flatMap(sample => sample.liquidity ?? [])
    const move = priceMove(before, now)
    if (fall !== undefined && shouldFire(move.fall, fall / 100, watch.fired.fall, at))
      await fire(watch, onEvent, { rule: 'fall', size: move.fall, from: move.high!, to: now.price!, liquidity: now.liquidity, history: prices }, { at, size: move.fall })
    if (jump !== undefined && shouldFire(move.jump, jump / 100, watch.fired.jump, at))
      await fire(watch, onEvent, { rule: 'jump', size: move.jump, from: move.low!, to: now.price!, liquidity: now.liquidity, history: prices }, { at, size: move.jump })
    const pull = liquidityPulled(before, now)
    if (drain !== undefined && shouldFire(pull.pulled, drain / 100, watch.fired.drain, at))
      await fire(watch, onEvent, { rule: 'drain', size: pull.pulled, from: pull.from!, to: now.liquidity!, history: depths }, { at, size: pull.pulled })
  }
}

interface PoolList { data: { attributes: { address: string, volume_usd?: { h24?: string } }, relationships: { base_token: { data: { id: string } } } }[] }

// The token's busiest pool where it is the token being traded, not the price it is paid in
export async function mainPool(network: string, address: string) {
  const { data } = await coingecko<PoolList>(`networks/${network}/tokens/${address}/pools`)
  const own = data.filter(pool => pool.relationships.base_token.data.id.toLowerCase().endsWith(address.toLowerCase()))
  const busiest = [...(own.length ? own : data)].sort((a, b) => Number(b.attributes.volume_usd?.h24 ?? 0) - Number(a.attributes.volume_usd?.h24 ?? 0))
  return busiest[0]?.attributes.address ?? null
}

const holderLists = new Map<string, { at: number, holders: Map<string, Holder> }>()

async function topHolders(network: string, address: string) {
  const key = `${network}:${address}`
  const cached = holderLists.get(key)
  if (cached && cached.at > Date.now() - 6 * HOUR)
    return cached.holders
  const { data } = await coingecko<{ data: { attributes: { holders: { address: string, rank: number, percentage: string }[] } } }>(
    `networks/${network}/tokens/${address}/top_holders`,
    { holders: '20' },
  )
  const holders = new Map(data.attributes.holders.map(holder => [holder.address.toLowerCase(), { rank: holder.rank, share: Number(holder.percentage) }]))
  holderLists.set(key, { at: Date.now(), holders })
  return holders
}

interface Trades {
  data: { attributes: { tx_hash: string, tx_from_address: string, from_token_address: string, from_token_amount: string, volume_in_usd: string, block_timestamp: string } }[]
}

async function checkSells(onEvent: OnEvent) {
  const watches = (await activeWatches('token')).filter(watch => watch.rules.sell !== undefined || watch.rules.holder !== undefined)
  await each(Map.groupBy(watches, watch => `${watch.network}:${watch.address}`).values(), group => group[0].label, async (group) => {
    const { network, address } = group[0]
    const pool = group[0].pool ?? await mainPool(network, address)
    if (!pool)
      return
    if (!group[0].pool)
      await setPool(network, address, pool)
    const wantsHolders = group.some(watch => watch.rules.holder !== undefined)
    const threshold = Math.min(...group.map(watch => watch.rules.sell ?? Infinity), wantsHolders ? HOLDER_MIN_USD : Infinity)
    const [{ data }, holders] = await Promise.all([
      coingecko<Trades>(`networks/${network}/pools/${pool}/trades`, { trade_volume_in_usd_greater_than: String(threshold) }),
      wantsHolders ? topHolders(network, address).catch(() => new Map<string, Holder>()) : new Map<string, Holder>(),
    ])
    const ours = data.map(trade => trade.attributes).filter(trade => trade.from_token_address.toLowerCase() === address.toLowerCase())
    const fresh = await Promise.all(ours.map(trade => firstSight(`sell:${network}:${trade.tx_hash}`)))
    const sells = ours.filter((_, index) => fresh[index]).reverse()
    const sent = new Map<number, number>()
    for (const trade of sells) {
      const time = Date.parse(trade.block_timestamp)
      const usd = Number(trade.volume_in_usd)
      for (const watch of group) {
        if (muted(watch) || time < watch.createdAt || (sent.get(watch.id) ?? 0) >= MAX_EVENTS)
          continue
        const big = watch.rules.sell !== undefined && usd >= watch.rules.sell
        const holder = watch.rules.holder !== undefined && usd >= HOLDER_MIN_USD ? holders.get(trade.tx_from_address.toLowerCase()) : undefined
        if (!big && !holder)
          continue
        sent.set(watch.id, (sent.get(watch.id) ?? 0) + 1)
        await fire(watch, onEvent, { rule: 'sell', usd, amount: Number(trade.from_token_amount), seller: trade.tx_from_address, tx: trade.tx_hash, time: time / 1000, big, holder })
      }
    }
  })
}

// Only what the wallet did after the watch began: its cursor is the newest transaction already looked at
async function checkWallets(onEvent: OnEvent) {
  await each(await activeWatches('wallet'), watch => watch.label, async (watch) => {
    const { newest, list } = await movements(watch.address, { limit: 20, since: watch.cursor ?? undefined })
    if (!newest)
      return
    await setCursor(watch.id, newest)
    if (!watch.cursor || muted(watch))
      return
    const found = list.reverse().map(movement => ({ movement, trades: tradesOf(movement) })).filter(item => item.trades.length)
    const info = await price(found.flatMap(item => item.trades), true)
    const symbol = (mint: string) => (mint === SOL ? 'SOL' : info.get(mint)?.symbol ?? `${mint.slice(0, 4)}…`)
    const least = watch.rules.trade ?? 1
    for (const { movement, trades } of found.slice(-MAX_EVENTS)) {
      const usd = Math.max(...trades.map(trade => trade.usd ?? 0))
      if (least > 1 && usd < least)
        continue
      const priced = trades.map(trade => ({ ...trade, symbol: symbol(trade.mint), otherSymbol: trade.other && symbol(trade.other), since: null }))
      await fire(watch, onEvent, { rule: 'trade', trades: priced, tx: movement.signature, time: movement.time })
    }
  })
}

export function startAlerts(onEvent: OnEvent) {
  every('alert prices', config.alertPriceSeconds, () => sampleTokens(onEvent))
  every('alert sells', config.alertTradeSeconds, () => checkSells(onEvent))
  every('alert wallets', config.alertWalletSeconds, () => checkWallets(onEvent))
  every('forget seen', 6 * 3600, async () => {
    await db.getRepository(Seen).delete({ at: LessThan(Date.now() - 3 * 86_400_000) })
  })
}
