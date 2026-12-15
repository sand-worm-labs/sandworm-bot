import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { test } from 'node:test'
import * as alerts from '#root/bot/callback-data/alerts.js'
import * as check from '#root/bot/callback-data/check.js'
import * as menu from '#root/bot/callback-data/menu.js'
import * as notebooks from '#root/bot/callback-data/notebooks.js'
import * as research from '#root/bot/callback-data/research.js'
import * as settings from '#root/bot/callback-data/settings.js'
import * as wallet from '#root/bot/callback-data/wallet.js'

// The longest values each button carries: a Solana address, an EVM address, a notebook id
const SOLANA = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
const EVM = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913'
const NOTEBOOK = '0b9f6a2e-1c3d-4e5f-8a7b-9c0d1e2f3a4b'

interface Data { pack: (values: any) => string, unpack: (data: string) => object, filter: () => RegExp }

const samples: [string, Data, object][] = [
  ['menu', menu.menuData, { choice: 'notebooks' }],
  ['noop', menu.noopData, {}],
  ['check', check.checkTokenData, { network: 'solana', address: SOLANA }],
  ['check evm', check.checkTokenData, { network: 'base', address: EVM }],
  ['list', check.listData, { kind: 'trending' }],
  ['wallet', wallet.walletData, { address: SOLANA, fresh: true }],
  ['watch token', alerts.watchTokenData, { network: 'solana', address: SOLANA }],
  ['watch wallet', alerts.watchWalletData, { address: SOLANA }],
  ['alert hint', alerts.alertHintData, { rule: 'liquidity' }],
  ['alert option', alerts.alertOptionData, { draft: 'a1b2c3d4e5', rule: 'liquidity', option: 2 }],
  ['alert save', alerts.alertSaveData, { draft: 'a1b2c3d4e5' }],
  ['alert cancel', alerts.alertCancelData, { draft: 'a1b2c3d4e5' }],
  ['alert remove', alerts.alertRemoveData, { draft: 'a1b2c3d4e5' }],
  ['alert edit', alerts.alertEditData, { watch: 123456 }],
  ['alert mute', alerts.alertMuteData, { watch: 123456, hours: 24 }],
  ['research offer', research.researchOfferData, { choice: 'cancel', question: 'a1b2c3d4e5f6' }],
  ['research button', research.researchButtonData, { depth: 'quick', question: 'a1b2c3d4e5f6' }],
  ['stop', research.stopData, {}],
  ['live', research.liveUpdatesData, {}],
  ['notebook', notebooks.notebookData, { action: notebooks.NOTEBOOK_ACTION.share, notebook: NOTEBOOK }],
  ['notebooks page', notebooks.notebooksPageData, { page: 12 }],
  ['workspaces', notebooks.workspacesData, {}],
  ['workspace', notebooks.workspaceData, { workspace: NOTEBOOK }],
  ['reports off', notebooks.reportsOffData, { notebook: NOTEBOOK }],
  ['schedule', notebooks.scheduleData, { choice: 'off', notebook: NOTEBOOK }],
  ['time zone', notebooks.timeZoneData, { index: 8, notebook: NOTEBOOK }],
  ['time zone alone', notebooks.timeZoneData, { index: 8, notebook: '' }],
  ['change time zone', notebooks.changeTimeZoneData, { notebook: NOTEBOOK }],
  ['settings', settings.settingsData, {}],
  ['settings live', settings.settingsLiveData, {}],
  ['model makers', settings.providersData, { page: 4 }],
  ['model list', settings.providerModelsData, { provider: 'thinkingmachines', page: 3 }],
  ['model', settings.modelData, { id: 'anthropic/claude-sonnet-5.5' }],
]

test('every button reads back what it was given, within Telegram\'s 64 bytes', () => {
  for (const [name, data, values] of samples) {
    const packed = data.pack(values)
    assert.ok(Buffer.byteLength(packed) <= 64, `${name} is ${Buffer.byteLength(packed)} bytes`)
    assert.match(packed, data.filter(), name)
    assert.deepEqual(data.unpack(packed), values, name)
  }
})

test('no button is caught by another button\'s handler', () => {
  const kinds = [...new Set(samples.map(([, data]) => data))]
  for (const [name, data, values] of samples) {
    const packed = data.pack(values)
    const takers = kinds.filter(other => other.filter().test(packed))
    assert.deepEqual(takers, [data], `${name} (${packed}) matches ${takers.length} handlers`)
  }
})

test('a model button carries any model id back, within Telegram\'s 64 bytes', () => {
  // The longest model id Sandworm offered on 2026-12-15
  const id = 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free'
  const packed = settings.modelButton(id)
  assert.ok(Buffer.byteLength(packed) <= 64, `model is ${Buffer.byteLength(packed)} bytes`)
  assert.match(packed, settings.modelData.filter())
  assert.equal(settings.pickedModel(packed), id)
})
