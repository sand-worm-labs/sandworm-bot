// The chat agent's own commands and buttons. Typed questions reach it through the menu feature.
import type { Context } from '#root/bot/context.js'
import { agentReplyData } from '#root/bot/callback-data/agent.js'
import { askAgent, newConversation, offeredReply } from '#root/bot/handlers/agent.js'
import { logHandle } from '#root/bot/helpers/logging.js'
import { Composer } from 'grammy'

const composer = new Composer<Context>()

const feature = composer.chatType('private')

feature.command('reset', logHandle('command-reset'), newConversation)

// A reply it offered, sent as if typed
feature.callbackQuery(agentReplyData.filter(), logHandle('agent-reply'), async (ctx) => {
  const said = offeredReply(agentReplyData.unpack(ctx.callbackQuery.data).said)
  if (!said)
    return ctx.answerCallbackQuery(ctx.t('button-expired'))
  await ctx.answerCallbackQuery(said)
  return askAgent(ctx, said)
})

export { composer as agentFeature }
