// How the chat agent hands work to its research sub-agents: only what it asks, within the message's token budget
import type { TokenBudget } from '#root/agent/budget.js'
import type { Asker } from '#root/agent/research.js'
import type { DelegationConfig, MessageFilterContext } from '@mastra/core/agent'
import { RESEARCH_CONTEXT_MESSAGES } from '#root/agent/constants/limits.js'
import { BUDGET_SPENT, NOTHING_HANDED_BACK } from '#root/agent/constants/replies.js'

// The lead may name a step count or new instructions for a sub-agent when it hands work over. Neither is taken: the budget
// is the only limit, and each sub-agent keeps its own instructions. Mastra passes on neither when they are empty.
const KEEP_OWN = { proceed: true, modifiedMaxSteps: 0, modifiedInstructions: '' }

// The person is told once, when the first piece of research is handed over
function handOver(asker: Asker, budget: TokenBudget) {
  let hasStarted = false
  return () => {
    if (budget.isSpent())
      return { proceed: false, rejectionReason: BUDGET_SPENT }
    if (!hasStarted)
      asker.onResearch?.()
    hasStarted = true
    return KEEP_OWN
  }
}

// A researcher sees the latest of the conversation, so "it" and "that drop" mean what they meant to the person. The checker
// and the writer work from the researchers' findings and see none of it. The lead's own instructions are not passed on.
function recentFor({ messages, primitiveId }: MessageFilterContext) {
  if (primitiveId !== 'researcher')
    return []
  return messages.filter(message => message.role === 'user' || message.role === 'assistant').slice(-RESEARCH_CONTEXT_MESSAGES)
}

// A sub-agent that hands back nothing would read to the lead as one that found nothing to say
function sayWhenEmpty({ success, result }: { success: boolean, result?: { text?: string } }) {
  const isEmpty = success && !result?.text?.trim()
  return isEmpty ? { resultText: NOTHING_HANDED_BACK } : undefined
}

/// How the chat agent hands work to its research sub-agents for one message
export function delegationFor(asker: Asker, budget: TokenBudget): DelegationConfig {
  return {
    messageFilter: recentFor,
    // So the checker and the writer are handed the researchers' findings as they were written, not retold by the lead
    enableResultReferences: true,
    onDelegationStart: handOver(asker, budget),
    onDelegationComplete: sayWhenEmpty,
  }
}
