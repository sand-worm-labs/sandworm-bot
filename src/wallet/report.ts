// What a Solana wallet holds, what it traded lately, and how those trades have done since
import type { Trade } from '#root/wallet/trades.js'
import { tokenInfo } from '#root/market/prices.js'
import { holdings, movements, SOL } from '#root/wallet/solana.js'
import { price, tradesOf } from '#root/wallet/trades.js'

export interface Holding { mint: string, symbol: string, amount: number, value: number }
export interface PricedTrade extends Trade { symbol: string, otherSymbol?: string, since: number | null }

export interface WalletReport {
  address: string
  total: number
  holdings: Holding[]
  // Tokens CoinGecko has no price for: spam, dust and very new tokens
  unpriced: number
  trades: PricedTrade[]
  transactions: number
  oldest: number | null
  buys: { count: number, up: number }
  sells: { count: number, fellAfter: number }
  // From buys and sells of the same token inside the window
  realized: { usd: number, tokens: number } | null
  // Tokens bought inside the window and still held
  open: { cost: number, value: number, tokens: number } | null
}

// A wallet with thousands of tokens is mostly spam: price the ones it traded, then this many others
const PRICE_LIMIT = 150

function realizedPnl(trades: PricedTrade[]) {
  const byMint = Map.groupBy(trades.filter(trade => trade.usd !== null), trade => trade.mint)
  let usd = 0
  let tokens = 0
  for (const list of byMint.values()) {
    const bought = list.filter(trade => trade.side === 'buy')
    const sold = list.filter(trade => trade.side === 'sell')
    const boughtAmount = bought.reduce((sum, trade) => sum + trade.amount, 0)
    const soldAmount = sold.reduce((sum, trade) => sum + trade.amount, 0)
    if (!boughtAmount || !soldAmount)
      continue
    const cost = bought.reduce((sum, trade) => sum + trade.usd!, 0) / boughtAmount
    const proceeds = sold.reduce((sum, trade) => sum + trade.usd!, 0) / soldAmount
    usd += (proceeds - cost) * Math.min(boughtAmount, soldAmount)
    tokens++
  }
  return tokens ? { usd, tokens } : null
}

function openPositions(trades: PricedTrade[], held: Map<string, number>, prices: Map<string, number | null>) {
  const bought = Map.groupBy(trades.filter(trade => trade.side === 'buy' && trade.usd !== null && trade.mint !== SOL), trade => trade.mint)
  let cost = 0
  let value = 0
  let tokens = 0
  for (const [mint, list] of bought) {
    const amount = list.reduce((sum, trade) => sum + trade.amount, 0)
    const kept = Math.min(amount, held.get(mint) ?? 0)
    const now = prices.get(mint)
    if (!kept || !now)
      continue
    cost += list.reduce((sum, trade) => sum + trade.usd!, 0) / amount * kept
    value += now * kept
    tokens++
  }
  return tokens ? { cost, value, tokens } : null
}

export async function walletReport(address: string, transactions = 30): Promise<WalletReport> {
  const [wallet, recent] = await Promise.all([holdings(address), movements(address, { limit: transactions })])
  const trades = recent.list.flatMap(tradesOf)
  const traded = new Set(trades.map(trade => trade.mint))
  const others = [...wallet.tokens.keys()].filter(mint => !traded.has(mint)).slice(0, PRICE_LIMIT)
  const [info] = await Promise.all([tokenInfo('solana', [SOL, ...traded, ...others]), price(trades)])

  const held = new Map([...wallet.tokens, [SOL, (wallet.tokens.get(SOL) ?? 0) + wallet.sol]])
  const valued = [...held].flatMap(([mint, amount]) => {
    const token = info.get(mint)
    return token?.price ? [{ mint, symbol: mint === SOL ? 'SOL' : token.symbol, amount, value: amount * token.price }] : []
  })
  const prices = new Map([...info].map(([mint, token]) => [mint, token.price]))
  const symbol = (mint: string) => (mint === SOL ? 'SOL' : info.get(mint)?.symbol ?? `${mint.slice(0, 4)}…`)
  const priced: PricedTrade[] = trades.map((trade) => {
    const now = prices.get(trade.mint)
    const paid = trade.usd === null ? null : trade.usd / trade.amount
    return {
      ...trade,
      symbol: symbol(trade.mint),
      otherSymbol: trade.other && symbol(trade.other),
      since: now && paid ? now / paid - 1 : null,
    }
  })
  const buys = priced.filter(trade => trade.side === 'buy' && trade.since !== null)
  const sells = priced.filter(trade => trade.side === 'sell' && trade.since !== null)

  return {
    address,
    total: valued.reduce((sum, holding) => sum + holding.value, 0),
    holdings: valued.sort((a, b) => b.value - a.value),
    unpriced: held.size - valued.length,
    trades: priced,
    transactions: recent.list.length,
    oldest: recent.list.at(-1)?.time ?? null,
    buys: { count: buys.length, up: buys.filter(trade => trade.since! > 0).length },
    sells: { count: sells.length, fellAfter: sells.filter(trade => trade.since! < 0).length },
    realized: realizedPnl(priced),
    open: openPositions(priced, held, prices),
  }
}
