import type { Context } from '#root/bot/context.js'
import { checkTokenData } from '#root/bot/callback-data/check.js'
import { check, sendCard, withMarketData } from '#root/bot/handlers/check.js'
import { logHandle } from '#root/bot/helpers/logging.js'
import { EVM_ADDRESS, SOLANA_ADDRESS } from '#root/bot/helpers/route.js'
import { Composer } from 'grammy'

const composer = new Composer<Context>()

const feature = composer.chatType('private')

feature.command('check', logHandle('command-check'), (ctx) => {
  const query = ctx.match.trim()
  if (!query)
    return ctx.reply('Send /check with a token name or address, like /check BONK')
  return withMarketData(ctx, () => check(ctx, query))
})

// A pasted address needs no command
feature.hears([SOLANA_ADDRESS, EVM_ADDRESS], logHandle('pasted-address'), ctx => withMarketData(ctx, () => check(ctx, ctx.msg.text ?? '')))

feature.callbackQuery(checkTokenData.filter(), logHandle('pick-token'), async (ctx) => {
  const { network, address } = checkTokenData.unpack(ctx.callbackQuery.data)
  await ctx.answerCallbackQuery()
  await withMarketData(ctx, () => sendCard(ctx, network, address))
})

export { composer as checkFeature }
