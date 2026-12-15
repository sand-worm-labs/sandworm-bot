import assert from 'node:assert/strict'
import { test } from 'node:test'
import { highlights } from '#root/sandworm/research.js'

test('the headline and numbers leave the text for the picture', () => {
  const found = highlights([
    'Three wallets did most of the buying.',
    '',
    '**HEADLINE:** Three wallets bought 61% of WIF this week',
    'NUMBER: 61% | of buys, 3 wallets',
    '- `NUMBER`: $4.2M | bought this week',
  ].join('\n'))
  assert.equal(found.text, 'Three wallets did most of the buying.')
  assert.equal(found.headline, 'Three wallets bought 61% of WIF this week')
  assert.deepEqual(found.figures, [{ value: '61%', label: 'of buys, 3 wallets' }, { value: '$4.2M', label: 'bought this week' }])
})

test('an answer without them is left alone, and at most three numbers are kept', () => {
  assert.deepEqual(highlights('Just text.'), { text: 'Just text.', headline: '', figures: [] })
  const many = highlights(['NUMBER: 1 | a', 'NUMBER: 2 | b', 'NUMBER: 3 | c', 'NUMBER: 4 | d'].join('\n'))
  assert.equal(many.figures.length, 3)
})
