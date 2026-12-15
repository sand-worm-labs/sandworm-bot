import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createTokenBudget } from '#root/agent/budget.js'
import { delegationFor } from '#root/agent/delegation.js'

type Start = () => { proceed: boolean, rejectionReason?: string }
type Complete = (context: { success: boolean, result?: { text?: string } }) => unknown

function delegationWith(spent: number, onResearch = () => {}) {
  const budget = createTokenBudget(10)
  budget.limits.onStepFinish({ usage: { totalTokens: spent } })
  const asker = { telegramId: 1, apiKey: 'key', timeZone: 'UTC', onResearch }
  const delegation = delegationFor(asker, budget)
  return {
    start: delegation.onDelegationStart as unknown as Start,
    complete: delegation.onDelegationComplete as unknown as Complete,
    filter: delegation.messageFilter!,
  }
}

test('hands work over while there are tokens, keeping the sub-agent\'s own steps and instructions', () => {
  const { start } = delegationWith(5)

  assert.deepEqual(start(), { proceed: true, modifiedMaxSteps: 0, modifiedInstructions: '' })
})

test('refuses to hand work over once the tokens are spent', () => {
  const { start } = delegationWith(10)

  const started = start()

  assert.equal(started.proceed, false)
  assert.match(started.rejectionReason ?? '', /tokens/)
})

test('tells the person research started once, however many researchers go', () => {
  let told = 0
  const { start } = delegationWith(0, () => {
    told += 1
  })

  start()
  start()
  start()

  assert.equal(told, 1)
})

test('sends a researcher the latest of the conversation, without the lead\'s instructions', () => {
  const { filter } = delegationWith(0)
  const said = Array.from({ length: 10 }, (_, index) => ({ role: index % 2 ? 'assistant' : 'user', content: `${index}` }))
  const messages = [{ role: 'system', content: 'You are the lead' }, ...said]

  const seen = filter({ messages, primitiveId: 'researcher' } as never) as { content: string }[]

  assert.deepEqual(seen.map(message => message.content), ['4', '5', '6', '7', '8', '9'])
})

test('sends the checker and the writer none of the conversation', () => {
  const { filter } = delegationWith(0)

  assert.deepEqual(filter({ messages: [{ role: 'user', content: 'Hi' }], primitiveId: 'checker' } as never), [])
  assert.deepEqual(filter({ messages: [{ role: 'user', content: 'Hi' }], primitiveId: 'writer' } as never), [])
})

test('says so when a sub-agent hands back nothing', () => {
  const { complete } = delegationWith(0)

  assert.deepEqual(complete({ success: true, result: { text: ' ' } }), { resultText: 'It handed back nothing.' })
  assert.equal(complete({ success: true, result: { text: 'Found it' } }), undefined)
})

test('a spent budget tells every agent to answer, and stops one that won\'t far past it', () => {
  const budget = createTokenBudget(10)

  assert.equal(budget.limits.prepareStep(), undefined)
  budget.limits.onStepFinish({ usage: { totalTokens: 10 } })
  assert.deepEqual(budget.limits.prepareStep(), { toolChoice: 'none' })
  assert.equal(budget.limits.stopWhen(), false)
  budget.limits.onStepFinish({ usage: { totalTokens: 10 } })
  assert.equal(budget.limits.stopWhen(), true)
})
