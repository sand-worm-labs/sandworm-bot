// How every agent tool is made: a failure is logged with its reason and told to the model, which can say so or try another
// way, and a tool that keeps failing in one message is not run again
import type { z } from 'zod'
import { MAX_TOOL_FAILURES } from '#root/agent/constants/limits.js'
import { GIVEN_UP } from '#root/agent/constants/replies.js'
import { isOutOfCredit } from '#root/agent/credit.js'
import { logger } from '#root/logger.js'
import { createTool } from '@mastra/core/tools'

// One message's work, so failures are counted per message
export interface Turn { requestId: string, failures: Map<string, number> }

export const newTurn = (requestId: string): Turn => ({ requestId, failures: new Map() })

interface Spec<Input extends z.ZodType> {
  id: string
  description: string
  input: Input
  run: (input: z.infer<Input>) => Promise<unknown>
}

export function tool<Input extends z.ZodType>(turn: Turn, { id, description, input, run }: Spec<Input>) {
  return createTool({
    id,
    description,
    inputSchema: input,
    execute: async (given) => {
      const failed = turn.failures.get(id) ?? 0
      if (failed >= MAX_TOOL_FAILURES)
        return GIVEN_UP
      try {
        return await run(given as z.infer<Input>)
      }
      catch (error) {
        // Spent credit ends the whole answer, not this one tool
        if (isOutOfCredit(error))
          throw error
        turn.failures.set(id, failed + 1)
        const reason = error instanceof Error ? error.message : String(error)
        logger.warn({ requestId: turn.requestId, tool: id, reason: reason.slice(0, 300) }, 'An agent tool failed')
        return `Failed: ${reason.slice(0, 300)}`
      }
    },
  })
}
