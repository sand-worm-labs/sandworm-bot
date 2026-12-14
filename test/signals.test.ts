import assert from 'node:assert/strict'
import { test } from 'node:test'
import { liquidityPulled, priceMove, shouldFire } from '#root/alerts/signals.js'

const minute = 60_000
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`)
const now = 10 * 3_600_000

test('a fall is measured from the hour\'s high, a jump from its low', () => {
  const samples = [{ at: now - 50 * minute, price: 1, liquidity: 100 }, { at: now - 20 * minute, price: 1.25, liquidity: 110 }]
  const move = priceMove(samples, { at: now, price: 1, liquidity: 100 })
  near(move.fall, 0.2)
  // Back where it started: no jump from the low
  near(move.jump, 0)
})

test('samples older than an hour do not count', () => {
  const move = priceMove([{ at: now - 90 * minute, price: 2, liquidity: null }], { at: now, price: 1, liquidity: null })
  near(move.fall, 0)
})

test('liquidity that only follows the price is not called pulled', () => {
  // Price halves: a constant-product pool keeps sqrt(0.5) of its dollar depth
  const pull = liquidityPulled([{ at: now - 30 * minute, price: 1, liquidity: 1000 }], { at: now, price: 0.5, liquidity: 1000 * Math.SQRT1_2 })
  assert.ok(pull.pulled < 1e-9)
})

test('liquidity removed at the same price is pulled', () => {
  const pull = liquidityPulled([{ at: now - 10 * minute, price: 1, liquidity: 1000 }], { at: now, price: 1, liquidity: 400 })
  near(pull.pulled, 0.6)
})

test('an alert repeats after an hour, or sooner when the move doubles', () => {
  assert.equal(shouldFire(0.12, 0.1, undefined, now), true)
  assert.equal(shouldFire(0.08, 0.1, undefined, now), false)
  assert.equal(shouldFire(0.15, 0.1, { at: now - 10 * minute, size: 0.12 }, now), false)
  assert.equal(shouldFire(0.25, 0.1, { at: now - 10 * minute, size: 0.12 }, now), true)
  assert.equal(shouldFire(0.12, 0.1, { at: now - 61 * minute, size: 0.12 }, now), true)
})
