// One message's tokens, counted across the chat agent and every sub-agent it hands research to. It is the only limit on a
// message: no step count and no clock. Once it is spent no tool may be called, so each agent answers from what it has.
import { BUDGET_HARD_STOP } from '#root/agent/constants/limits.js'

interface Step { usage?: { totalTokens?: number } }

export function createTokenBudget(limit: number) {
  let spent = 0
  const isSpent = () => spent >= limit

  // Given to every agent of the message as its default options
  const limits = {
    onStepFinish: ({ usage }: Step) => {
      spent += usage?.totalTokens ?? 0
    },
    prepareStep: () => (isSpent() ? { toolChoice: 'none' as const } : undefined),
    // Mastra stops after five steps unless given a rule of its own. This one stops only a model that goes on calling tools
    // after it was told to answer.
    stopWhen: () => spent >= limit * BUDGET_HARD_STOP,
  }
  return { isSpent, spent: () => spent, limits }
}

export type TokenBudget = ReturnType<typeof createTokenBudget>
