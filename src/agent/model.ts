import { createHash } from 'node:crypto'
// Where the agent's models run: OpenRouter, on the person's own key, so what they use is counted against their credit
import { APP_TITLE, OPENROUTER_URL } from '#root/agent/constants/openrouter.js'

export function modelFor(model: string, apiKey: string) {
  const id: `${string}/${string}` = `openrouter/${model}`
  return { id, url: OPENROUTER_URL, apiKey, headers: { 'X-Title': APP_TITLE } }
}

// Tells OpenRouter one person's calls apart without naming them
export function providerOptionsFor(telegramId: number) {
  const user = createHash('sha256').update(`telegram:${telegramId}`).digest('hex').slice(0, 32)
  return { openrouter: { user } }
}

interface Step {
  text: string
  toolCalls: { payload: { toolName: string } }[]
  toolResults: { payload: { result: unknown } }[]
}

// What the person reads: what was said once the work was done. A model writes a line before each step and often says its
// answer twice, and all of that run together is not an answer. Offering replies closes a turn, so it is not work. A line
// that only repeats what a tool told the model is not an answer either.
export function finalAnswer(steps: Step[], closingTools: string[]) {
  const isWorking = ({ toolCalls }: Step) => toolCalls.some(({ payload }) => !closingTools.includes(payload.toolName))
  const toolReplies = new Set(steps.flatMap(({ toolResults }) => toolResults.map(({ payload }) => String(payload.result).trim())))
  const lastWork = steps.findLastIndex(isWorking)
  const closing = steps.slice(lastWork + 1).map(({ text }) => text.trim()).filter(text => !toolReplies.has(text))
  return closing.reduce((kept, text) => (text.length > kept.length ? text : kept), '')
}
