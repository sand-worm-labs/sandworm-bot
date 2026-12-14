// The menu's buttons, and messages typed without a command
import type { Context } from '#root/bot/context.js'
import type { ListKind } from '#root/discover.js'
import { showAlerts } from '#root/bot/features/alerts.js'
import { answer, check } from '#root/bot/features/check.js'
import { sendList } from '#root/bot/features/discover.js'
import { showAccount } from '#root/bot/features/login.js'
import { showNotebooks, typedZone } from '#root/bot/features/notebooks.js'
import { askForQuestion, offerResearch } from '#root/bot/features/research.js'
import { showWallet } from '#root/bot/features/wallet.js'
import { logHandle } from '#root/bot/helpers/logging.js'
import { menuKeyboard } from '#root/bot/keyboards/menu.js'
import { route, SOLANA_ADDRESS } from '#root/bot/route.js'
import { Composer } from 'grammy'

const help = (ctx: Context) => ctx.reply(ctx.t('help-text'), { reply_markup: menuKeyboard() })

// The answer to a question the bot just asked
function answerAsked(ctx: Context, text: string) {
  const asked = ctx.session.asking
  ctx.session.asking = undefined
  if (asked === 'timezone')
    return typedZone(ctx, text)
  if (asked === 'wallet')
    return SOLANA_ADDRESS.test(text) ? showWallet(ctx, text) : ctx.reply(ctx.t('wallet-solana-only'))
  return offerResearch(ctx, text)
}

const composer = new Composer<Context>()

const feature = composer.chatType('private')

feature.callbackQuery(/^menu:(\w+)$/, logHandle('menu'), async (ctx) => {
  const [, choice] = ctx.match as RegExpMatchArray
  await ctx.answerCallbackQuery()
  if (choice === 'check')
    return ctx.reply(ctx.t('ask-token'))
  if (choice === 'research')
    return askForQuestion(ctx)
  return help(ctx)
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
      return answer(ctx, () => check(ctx, wanted.query))
    case 'account':
      return showAccount(ctx, ctx.from.id)
    case 'trending':
    case 'new':
      return answer(ctx, () => sendList(ctx, wanted.kind as ListKind))
    case 'alerts':
      return showAlerts(ctx)
    case 'notebooks':
      return showNotebooks(ctx)
    case 'help':
      return help(ctx)
    default:
      return offerResearch(ctx, text)
  }
})

export { composer as menuFeature }
