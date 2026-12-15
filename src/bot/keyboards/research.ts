import type { Run } from '#root/sandworm/store.js'
import { randomBytes } from 'node:crypto'
import { liveUpdatesData, researchButtonData, stopData } from '#root/bot/callback-data/research.js'
import { InlineKeyboard } from 'grammy'

// Questions waiting for a button press. A button holds only an id: Telegram allows 64 bytes there.
const offered = new Map<string, string>()

export function rememberQuestion(question: string) {
  const id = randomBytes(6).toString('hex')
  offered.set(id, question)
  return id
}

export function offeredQuestion(id: string) {
  return offered.get(id)
}

// A button on any message (an alert, a wallet, an answer) for research on this question. A quick one starts at once;
// a report opens the research card first, where the person confirms it.
export function researchButton(question: string, quick: boolean) {
  return researchButtonData.pack({ depth: quick ? 'quick' : 'deep', question: rememberQuestion(question) })
}

export function stopKeyboard() {
  return new InlineKeyboard().text('🛑 Stop', stopData.pack({}))
}

// While it runs: the notebook being built, Stop, and the live log switch
export function runningKeyboard(run: Run, live: boolean) {
  return new InlineKeyboard()
    .url('👀 Watch it live', run.url)
    .text('🛑 Stop', stopData.pack({}))
    .row()
    .text(live ? '📜 Live updates: on' : '📜 Live updates: off', liveUpdatesData.pack({}))
}
