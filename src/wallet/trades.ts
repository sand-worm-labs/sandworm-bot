// Reads trades out of what a transaction did to a wallet, and prices them
import type { Movement } from '#root/wallet/solana.js'
import { priceAt, tokenInfo } from '#root/market/prices.js'
import { SOL } from '#root/wallet/solana.js'

const DOLLARS = new Map([
  ['EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'USDC'],
  ['Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', 'USDT'],
  ['USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB', 'USD1'],
  ['2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo', 'PYUSD'],
])
const STABLE = new Set(DOLLARS.keys())

// The name of what a trade was paid in
export const quoteName = (mint: string) => (mint === SOL ? 'SOL' : DOLLARS.get(mint) ?? 'tokens')
// What people pay with
const QUOTES = new Set([SOL, ...STABLE])

export interface Trade {
  signature: string
  time: number
  side: 'buy' | 'sell'
  mint: string
  amount: number
  // What was paid or received for it: SOL or a dollar coin. Missing in a swap of one token for another.
  quote?: { mint: string, amount: number }
  // The token on the other side of a swap
  other?: string
  usd: number | null
}

const unpriced = (signature: string, time: number) => ({ signature, time, usd: null })

// Transfers, airdrops and bundles of many tokens are not trades and give nothing
export function tradesOf({ signature, time, changes }: Movement): Trade[] {
  const entries = [...changes]
  const tokens = entries.filter(([mint]) => !QUOTES.has(mint))
  const quotes = entries.filter(([mint]) => QUOTES.has(mint))
  const gained = tokens.filter(([, amount]) => amount > 0)
  const spent = tokens.filter(([, amount]) => amount < 0)
  const biggest = (list: [string, number][]) => [...list].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0]

  if (tokens.length === 1 && quotes.length) {
    const [mint, amount] = tokens[0]
    // A dollar coin is the payment when there is one; SOL beside it is fees and rent
    const opposite = quotes.filter(([, quote]) => Math.sign(quote) !== Math.sign(amount))
    const paid = opposite.find(([quote]) => STABLE.has(quote)) ?? opposite[0]
    if (!paid)
      return []
    return [{ ...unpriced(signature, time), side: amount > 0 ? 'buy' : 'sell', mint, amount: Math.abs(amount), quote: { mint: paid[0], amount: Math.abs(paid[1]) } }]
  }
  if (gained.length === 1 && spent.length === 1) {
    const [bought, boughtAmount] = gained[0]
    const [sold, soldAmount] = spent[0]
    return [
      { ...unpriced(signature, time), side: 'sell', mint: sold, amount: -soldAmount, other: bought },
      { ...unpriced(signature, time), side: 'buy', mint: bought, amount: boughtAmount, other: sold },
    ]
  }
  // SOL bought or sold for dollars
  const sol = changes.get(SOL)
  const dollars = biggest(quotes.filter(([mint, amount]) => STABLE.has(mint) && sol && Math.sign(amount) !== Math.sign(sol)))
  if (!tokens.length && sol && dollars)
    return [{ ...unpriced(signature, time), side: sol > 0 ? 'buy' : 'sell', mint: SOL, amount: Math.abs(sol), quote: { mint: dollars[0], amount: Math.abs(dollars[1]) } }]
  return []
}

// Dollars at the time of each trade: what was paid when that is known, otherwise the token's price that hour
export async function price(trades: Trade[], live = false) {
  const mints = [...new Set(trades.flatMap(trade => [trade.mint, SOL]))]
  const info = await tokenInfo('solana', mints)
  const at = async (mint: string, time: number) => {
    if (STABLE.has(mint))
      return 1
    const token = info.get(mint)
    if (live || !token?.pool)
      return token?.price ?? null
    return await priceAt('solana', token.pool, mint, time).catch(() => null)
  }
  await Promise.all(trades.map(async (trade) => {
    const unit = trade.quote ? await at(trade.quote.mint, trade.time) : await at(trade.mint, trade.time)
    const amount = trade.quote ? trade.quote.amount : trade.amount
    trade.usd = unit === null ? null : unit * amount
  }))
  return info
}
