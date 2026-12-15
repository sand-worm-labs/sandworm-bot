import assert from 'node:assert/strict'
import { test } from 'node:test'
import { COINGECKO_METHODS } from '#root/agent/coingecko-methods.js'
// The SDK CoinGecko's MCP server runs the research model's code against
import Coingecko from '@coingecko/coingecko-typescript'

// "coins.marketChart.get(id, query): ..." is client.coins.marketChart.get
const pathOf = (method: string) => method.split('(')[0]!.split('.')

function find(client: object, path: string[]) {
  return path.reduce<unknown>((found, key) => (found as Record<string, unknown> | undefined)?.[key], client)
}

test('every CoinGecko method research is told of is one the SDK has', () => {
  const client = new Coingecko({ proAPIKey: 'test' })

  const missing = COINGECKO_METHODS.filter(method => typeof find(client, pathOf(method)) !== 'function')

  assert.deepEqual(missing, [], 'Run npm run coingecko:methods after upgrading @coingecko/coingecko-mcp')
})

test('each method is listed once', () => {
  const calls = COINGECKO_METHODS.map(method => pathOf(method).join('.'))

  assert.equal(new Set(calls).size, calls.length)
})
