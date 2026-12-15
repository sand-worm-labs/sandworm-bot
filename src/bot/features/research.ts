import type { Context } from '#root/bot/context.js'
import { isAgentOn } from '#root/agent/keys.js'
import { liveUpdatesData, researchButtonData, researchOfferData, stopData } from '#root/bot/callback-data/research.js'
import { askAgent, askOrOffer } from '#root/bot/handlers/agent.js'
import { check, withMarketData } from '#root/bot/handlers/check.js'
import { askForDeepQuestion, askForQuestion, askInThread, offerResearch, research, stop } from '#root/bot/handlers/research.js'
import { logHandle } from '#root/bot/helpers/logging.js'
import { offeredQuestion } from '#root/bot/keyboards/research.js'
import { getThread } from '#root/sandworm/store.js'
import { getUser, updateUser } from '#root/users.js'
import { Composer } from 'grammy'

const composer = new Composer<Context>()

const feature = composer.chatType('private')

// /ask is the chat agent (simple research, no notebook); /research opens the research card, where a report is confirmed
feature.command('ask', logHandle('command-ask'), ctx =>
  ctx.match ? askOrOffer(ctx, ctx.match.trim()) : askForQuestion(ctx))

feature.command('research', logHandle('command-research'), ctx =>
  ctx.match ? offerResearch(ctx, ctx.match.trim()) : askForDeepQuestion(ctx))

feature.command('stop', logHandle('command-stop'), stop)

// The live log, for this run and the next ones
feature.callbackQuery(liveUpdatesData.filter(), logHandle('live-updates'), async (ctx) => {
  const liveUpdates = !(await getUser(ctx.from.id)).liveUpdates
  await updateUser(ctx.from.id, { liveUpdates })
  return ctx.answerCallbackQuery(ctx.t(liveUpdates ? 'research-live-on' : 'research-live-off'))
})

feature.callbackQuery(stopData.filter(), logHandle('stop'), async (ctx) => {
  await ctx.answerCallbackQuery()
  return stop(ctx)
})

// The research card: quick, a report (confirmed here), a token after all, or cancel
feature.callbackQuery(researchOfferData.filter(), logHandle('research'), async (ctx) => {
  const { choice, question: id } = researchOfferData.unpack(ctx.callbackQuery.data)
  await ctx.answerCallbackQuery()
  const question = offeredQuestion(id)
  if (choice === 'cancel')
    return ctx.editMessageText(ctx.t('research-cancelled'))
  if (!question)
    return ctx.editMessageText(ctx.t('research-expired'))
  if (choice === 'token')
    return withMarketData(ctx, () => check(ctx, question))
  if (choice === 'quick' && isAgentOn())
    return askAgent(ctx, question)
  return research(ctx, question, choice === 'quick', ctx.callbackQuery.message?.message_id)
})

feature.callbackQuery(researchButtonData.filter(), logHandle('research-button'), async (ctx) => {
  const { depth, question: id } = researchButtonData.unpack(ctx.callbackQuery.data)
  await ctx.answerCallbackQuery()
  const question = offeredQuestion(id)
  if (!question)
    return ctx.reply(ctx.t('research-expired'))
  if (depth !== 'quick')
    return offerResearch(ctx, question)
  return isAgentOn() ? askAgent(ctx, question) : research(ctx, question, true)
})

// A reply to an answer asks more in the same Sandworm chat
feature.on('message:text', async (ctx, next) => {
  const thread = await getThread(ctx.chat.id, ctx.msg.reply_to_message?.message_id)
  if (!thread || ctx.msg.text.startsWith('/'))
    return next()
  return askInThread(ctx, thread, ctx.msg.text)
})

export { composer as researchFeature }
