import assert from 'node:assert/strict'
import { test } from 'node:test'
import { route } from '#root/bot/route.js'

test('typed messages go where they can be answered', () => {
  const cases: [string, string][] = [
    ['BONK', 'token'],
    ['is WIF safe?', 'token'],
    ['5g1mPDQMYUc7ic4DwaSGHkvgdykbFZsjiswR8eKfdn8E', 'token'],
    ['my alerts', 'alerts'],
    ['notebooks', 'notebooks'],
    ['am I signed in?', 'account'],
    ['why is BONK down?', 'research'],
  ]
  for (const [text, kind] of cases)
    assert.equal(route(text).kind, kind, text)
})
