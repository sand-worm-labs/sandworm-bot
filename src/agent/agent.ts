// The chat agent, as in Sandworm Stocks: one message from the person, answered by the cheap chat model with the bot's own
// tools, which reads the whole conversation from memory and hands harder questions to its research sub-agents
import type { Extras } from '#root/agent/tools/actions.js'
import { randomUUID } from 'node:crypto'
import { raceAbort } from '#root/agent/abort.js'
import { createTokenBudget } from '#root/agent/budget.js'
import { CUT_SHORT } from '#root/agent/constants/replies.js'
import { AGENT_TIMEOUT_MS } from '#root/agent/constants/limits.js'
import { delegationFor } from '#root/agent/delegation.js'
import { chatInstructions } from '#root/agent/instructions.js'
import { keyFor } from '#root/agent/keys.js'
import { conversationOf, memoryFor } from '#root/agent/memory.js'
import { finalAnswer, modelFor, providerOptionsFor } from '#root/agent/model.js'
import { researchTeam } from '#root/agent/research.js'
import { actionTools, newExtras } from '#root/agent/tools/actions.js'
import { marketTools } from '#root/agent/tools/market.js'
import { newTurn } from '#root/agent/tools/tool.js'
import { config } from '#root/config.js'
import { logger } from '#root/logger.js'
import { timeZoneOf } from '#root/users.js'
import { Agent } from '@mastra/core/agent'

export interface Answer { text: string, extras: Extras }

// What the person said, under the id it is already kept under in their conversation, so Mastra replaces it, not repeats it
export interface Said { id: string, text: string }

// Tools that close a turn rather than work towards its answer
const CLOSING_TOOLS = ['suggest_replies', 'show_token', 'offer_deep_research']

export async function answer(telegramId: number, said: Said, onResearch?: () => void, signal = AbortSignal.timeout(AGENT_TIMEOUT_MS)): Promise<Answer> {
  const requestId = randomUUID()
  const startedAt = Date.now()
  const [apiKey, zone] = await raceAbort(Promise.all([keyFor(telegramId), timeZoneOf(telegramId)]), signal)
  const timeZone = zone ?? 'UTC'
  const turn = newTurn(requestId)
  const extras = newExtras()
  const budget = createTokenBudget(config.agentMaxTokens)
  const asker = { telegramId, apiKey, timeZone, onResearch, signal }

  const agent = new Agent({
    id: 'chat',
    name: 'Sandworm',
    instructions: chatInstructions(timeZone),
    model: modelFor(config.chatModel, apiKey),
    memory: memoryFor(apiKey),
    tools: {
      ...marketTools(turn),
      ...actionTools(turn, telegramId, extras),
    },
    agents: await raceAbort(researchTeam(turn, asker, budget), signal),
    defaultOptions: { ...budget.limits, delegation: delegationFor(asker, budget), abortSignal: signal },
  })
  const message = { id: said.id, role: 'user' as const, createdAt: new Date(), content: { format: 2 as const, parts: [{ type: 'text' as const, text: said.text }] } }
  const result = await raceAbort(agent.generate([message], {
    memory: conversationOf(telegramId),
    providerOptions: providerOptionsFor(telegramId),
    abortSignal: signal,
  }), signal)
  signal.throwIfAborted()

  const text = finalAnswer(result.steps, CLOSING_TOOLS) || CUT_SHORT
  // The budget's count has the sub-agents' tokens, which the lead's usage leaves out
  logger.info({ requestId, ms: Date.now() - startedAt, steps: result.steps.length, tokens: budget.spent() }, 'Answered')
  return { text, extras }
}
