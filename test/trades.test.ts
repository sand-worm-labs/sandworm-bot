import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SOL } from '#root/wallet/solana.js'
import { tradesOf } from '#root/wallet/trades.js'

const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const WIF = 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm'
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
const move = (changes: [string, number][]) => ({ signature: 's', time: 1, changes: new Map(changes) })

test('paying SOL for a token is a buy', () => {
  const [trade] = tradesOf(move([[WIF, 500], [SOL, -2]]))
  assert.deepEqual([trade.side, trade.mint, trade.amount, trade.quote], ['buy', WIF, 500, { mint: SOL, amount: 2 }])
})

test('a dollar coin is the payment even beside SOL rent', () => {
  const [trade] = tradesOf(move([[WIF, -500], [USDC, 80], [SOL, -0.006]]))
  assert.deepEqual([trade.side, trade.quote?.mint], ['sell', USDC])
})

test('one token for another is a sell and a buy', () => {
  const trades = tradesOf(move([[WIF, -500], [BONK, 1e9]]))
  assert.deepEqual(trades.map(trade => [trade.side, trade.mint, trade.other]), [['sell', WIF, BONK], ['buy', BONK, WIF]])
})

test('SOL bought with dollars is a SOL trade', () => {
  const [trade] = tradesOf(move([[SOL, 3], [USDC, -400]]))
  assert.deepEqual([trade.side, trade.mint], ['buy', SOL])
})

test('a token arriving with nothing paid is not a trade', () => {
  assert.deepEqual(tradesOf(move([[WIF, 500]])), [])
})
