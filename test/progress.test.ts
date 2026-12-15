import type { Cell } from '#root/notebooks/api.js'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { friendlyError, Progress } from '#root/bot/helpers/progress.js'
import { chatFailure } from '#root/sandworm/research.js'

const MINUTE = 60_000
function cell(state: string, executedAt?: string, error?: string): Cell {
  return { id: 'c1', title: 'Pools on Base', state, executedAt, error: error ? { message: error } : undefined }
}

test('errors are put in plain words, keeping the original line', () => {
  assert.match(friendlyError('HTTPError: 429 Too Many Requests'), /^the data source is rate-limiting requests \(HTTPError: 429/)
  assert.match(friendlyError('ReadTimeout: timed out after 60s'), /^a request took too long/)
  assert.match(friendlyError('KeyError: \'price\''), /^the cell's code has a bug/)
  assert.equal(friendlyError('\n  Something odd <here>\nmore'), 'Something odd &lt;here&gt;')
  assert.equal(friendlyError(), 'unknown error')
})

test('results already in the notebook are not reported as news', () => {
  const progress = new Progress()
  assert.deepEqual(progress.cells([cell('error', '2026-12-15T10:00:00Z', 'boom')]), [])
  assert.deepEqual(progress.cells([cell('error', '2026-12-15T10:00:00Z', 'boom')]), [])
})

test('a failed step gets one message, and a fix is logged', () => {
  const progress = new Progress()
  progress.cells([])
  const failed = progress.cells([cell('error', '2026-12-15T10:01:00Z', 'HTTP 429')])
  assert.equal(failed.length, 1)
  assert.equal(failed[0]!.key, 'error:c1')
  assert.match(failed[0]!.text, /rate-limiting/)
  assert.deepEqual(progress.cells([cell('error', '2026-12-15T10:01:00Z', 'HTTP 429')]), [])
  assert.match(progress.status(), /1 failing/)

  progress.cells([cell('success', '2026-12-15T10:02:00Z')])
  assert.match(progress.log('q'), /ran, fixed/)
  assert.match(progress.status(), /1 ran/)
  assert.doesNotMatch(progress.status(), /failing/)
})

test('a step running past four minutes gets one message', () => {
  const progress = new Progress()
  const start = Date.now()
  progress.cells([])
  assert.deepEqual(progress.cells([cell('running')], start), [])
  assert.deepEqual(progress.cells([cell('running')], start + 3 * MINUTE), [])
  const slow = progress.cells([cell('running')], start + 4 * MINUTE)
  assert.equal(slow[0]?.key, 'slow:c1')
  assert.deepEqual(progress.cells([cell('running')], start + 8 * MINUTE), [])
})

test('what the agent does shows in the status and the log', () => {
  const progress = new Progress()
  progress.activity({ kind: 'cell', action: 'created', title: 'Top pools' })
  progress.activity({ kind: 'text', text: '  Pulling the pools now.  ' })
  assert.match(progress.status(), /Added “Top pools”/)
  assert.match(progress.status(), /1 cell written/)
  const log = progress.log('Top stocks on Base')
  assert.match(log, /Pulling the pools now\./)
  assert.equal(progress.changed, false)
  progress.round(2, 4)
  assert.equal(progress.changed, true)
  assert.match(progress.status(), /round 2 of 4/)
})

test('errors from the AI service become a next step', () => {
  assert.match(chatFailure('status_code: 402, model_name: anthropic/claude-sonnet-5.5, body: {"error":"Insufficient credits"}'), /used up. Join our Discord/)
  assert.match(chatFailure('status_code: 429, body: rate limited'), /busy right now/)
  assert.match(chatFailure('This endpoint\'s maximum context length is 200000 tokens'), /too long for the model/)
  assert.equal(chatFailure('\nWeird thing happened\nTraceback'), 'Sandworm hit an error: Weird thing happened')
  assert.equal(chatFailure(''), 'Sandworm could not finish.')
})
