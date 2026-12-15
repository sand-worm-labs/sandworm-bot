// Research by sub-agents, as in Sandworm Stocks: the chat agent splits a question into parts and hands each to a researcher on
// the research model, all at once; hands their findings to a checker, which says what is missing; sends researchers after
// that; then hands every finding to a writer. No notebook is made; deep research (a Sandworm notebook) is separate.
import type { TokenBudget } from '#root/agent/budget.js'
import type { Turn } from '#root/agent/tools/tool.js'
import { raceAbort } from '#root/agent/abort.js'
import { coingeckoMcpTools } from '#root/agent/coingecko-mcp.js'
import {
  CHECKER_DESCRIPTION,
  judgeInstructions,
  RESEARCHER_DESCRIPTION,
  researchInstructions,
  writeInstructions,
  WRITER_DESCRIPTION,
} from '#root/agent/instructions.js'
import { modelFor, providerOptionsFor } from '#root/agent/model.js'
import { marketTools } from '#root/agent/tools/market.js'
import { canSearch, webTools } from '#root/agent/tools/web.js'
import { config } from '#root/config.js'
import { Agent } from '@mastra/core/agent'

// Who the research is for: their key pays for it, their time zone dates it, and they are told when it starts
export interface Asker { telegramId: number, apiKey: string, timeZone: string, onResearch?: () => void, signal?: AbortSignal }

interface Role { id: string, model: string, description: string, instructions: string }

// Mastra doesn't pass the lead's options on, so the budget and the person's provider options are each sub-agent's own
function subAgent(asker: Asker, budget: TokenBudget, role: Role, tools = {}) {
  const { id, model, description, instructions } = role
  const providerOptions = providerOptionsFor(asker.telegramId)
  return new Agent({
    id,
    name: id,
    description,
    instructions,
    model: modelFor(model, asker.apiKey),
    tools,
    defaultOptions: { ...budget.limits, providerOptions, ...(asker.signal ? { abortSignal: asker.signal } : {}) },
  })
}

/// The researcher, checker and writer the chat agent hands research to. The cheap chat model is enough to say what is missing.
export async function researchTeam(turn: Turn, asker: Asker, budget: TokenBudget) {
  asker.signal?.throwIfAborted()
  const { timeZone } = asker
  const coingecko = await raceAbort(coingeckoMcpTools(), asker.signal)
  const hasCoingecko = Object.keys(coingecko).length > 0
  const tools = { ...marketTools(turn), ...(canSearch() ? webTools(turn) : {}), ...coingecko }
  const researcher: Role = {
    id: 'researcher',
    model: config.researchModel,
    description: RESEARCHER_DESCRIPTION,
    instructions: researchInstructions(timeZone, hasCoingecko),
  }
  const checker: Role = { id: 'checker', model: config.chatModel, description: CHECKER_DESCRIPTION, instructions: judgeInstructions(timeZone) }
  const writer: Role = { id: 'writer', model: config.researchModel, description: WRITER_DESCRIPTION, instructions: writeInstructions(timeZone) }
  return {
    researcher: subAgent(asker, budget, researcher, tools),
    checker: subAgent(asker, budget, checker),
    writer: subAgent(asker, budget, writer),
  }
}
