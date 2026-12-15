// The menu's buttons, and messages typed without a command
import type { Context } from '#root/bot/context.js'
import { menuData } from '#root/bot/callback-data/menu.js'
import { askAgent, askOrOffer } from '#root/bot/handlers/agent.js'
import { showAlerts } from '#root/bot/handlers/alerts.js'
import { check, withMarketData } from '#root/bot/handlers/check.js'
import { sendList } from '#root/bot/handlers/discover.js'
import { showNotebooks, typedZone } from '#root/bot/handlers/notebooks.js'
import { askForQuestion, offerResearch } from '#root/bot/handlers/research.js'
import { showWallet } from '#root/bot/handlers/wallet.js'
import { showHelp } from '#root/bot/handlers/welcome.js'
import { isAgentOn } from '#root/agent/keys.js'
import { logHandle } from '#root/bot/helpers/logging.js'
import { route, SOLANA_ADDRESS } from '#root/bot/helpers/route.js'
import { Composer } from 'grammy'

// The answer to a question the bot just asked
function answerAsked(ctx: Context, text: string) {
  const asked = ctx.session.asking
  ctx.session.asking = undefined
  if (asked === 'timezone')
    return typedZone(ctx, text)
  if (asked === 'deep')
    return isAgentOn() ? askAgent(ctx, text) : offerResearch(ctx, text)
  if (asked === 'wallet')
    return SOLANA_ADDRESS.test(text) ? showWallet(ctx, text) : ctx.reply(ctx.t('wallet-solana-only'))
  return askOrOffer(ctx, text)
}

const composer = new Composer<Context>()

const feature = composer.chatType('private')

feature.callbackQuery(menuData.filter({ choice: 'check' }), logHandle('menu'), async (ctx) => {
  await ctx.answerCallbackQuery()
  return ctx.reply(ctx.t('ask-token'))
})

feature.callbackQuery(menuData.filter({ choice: 'research' }), logHandle('menu'), async (ctx) => {
  await ctx.answerCallbackQuery()
  return askForQuestion(ctx)
})

feature.callbackQuery(menuData.filter({ choice: 'help' }), logHandle('menu'), async (ctx) => {
  await ctx.answerCallbackQuery()
  return showHelp(ctx)
})

feature.on('message:text', logHandle('typed-message'), (ctx, next) => {
  const text = ctx.msg.text.trim()
  if (text.startsWith('/'))
    return next()
  if (ctx.session.asking)
    return answerAsked(ctx, text)
  const wanted = route(text)
  switch (wanted.kind) {
    case 'token':
      return withMarketData(ctx, () => check(ctx, wanted.query))
    case 'trending':
    case 'new':
      return withMarketData(ctx, () => sendList(ctx, wanted.kind as 'trending' | 'new'))
    case 'alerts':
      return showAlerts(ctx)
    case 'notebooks':
      return showNotebooks(ctx)
    case 'help':
      return showHelp(ctx)
    default:
      return askOrOffer(ctx, text)
  }
})

export { composer as menuFeature }
