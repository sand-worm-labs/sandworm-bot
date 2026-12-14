// The menu's buttons, the features still being built, and messages typed without a command.
import type { Context } from '#root/bot/context.js'
import type { ListKind } from '#root/discover.js'
import { answer, check } from '#root/bot/features/check.js'
import { sendList } from '#root/bot/features/discover.js'
import { showAccount } from '#root/bot/features/login.js'
import { askForQuestion, offerResearch } from '#root/bot/features/research.js'
import { logHandle } from '#root/bot/helpers/logging.js'
import { menuKeyboard, openSandworm } from '#root/bot/keyboards/menu.js'
import { route } from '#root/bot/route.js'
import { Composer } from 'grammy'

function soon(ctx: Context, feature: string) {
  return ctx.reply(ctx.t(`soon-${feature}`), { reply_markup: openSandworm() })
}

const help = (ctx: Context) => ctx.reply(ctx.t('help-text'), { reply_markup: menuKeyboard() })

const composer = new Composer<Context>()

const feature = composer.chatType('private')

for (const name of ['wallet', 'alerts'])
  feature.command(name, logHandle(`command-${name}`), ctx => soon(ctx, name))

feature.callbackQuery(/^menu:(\w+)$/, logHandle('menu'), async (ctx) => {
  const [, choice] = ctx.match as RegExpMatchArray
  await ctx.answerCallbackQuery()
  if (choice === 'check')
    return ctx.reply(ctx.t('ask-token'))
  if (choice === 'research')
    return askForQuestion(ctx)
  if (choice === 'help')
    return help(ctx)
  return soon(ctx, choice)
})

feature.on('message:text', logHandle('typed-message'), (ctx, next) => {
  const text = ctx.msg.text.trim()
  if (text.startsWith('/'))
    return next()
  if (ctx.session.asking) {
    ctx.session.asking = false
    return offerResearch(ctx, text)
  }
  const wanted = route(text)
  if (wanted.kind === 'token')
    return answer(ctx, () => check(ctx, wanted.query))
  if (wanted.kind === 'account')
    return showAccount(ctx, ctx.from.id)
  if (wanted.kind === 'trending' || wanted.kind === 'new')
    return answer(ctx, () => sendList(ctx, wanted.kind as ListKind))
  if (wanted.kind === 'help')
    return help(ctx)
  return offerResearch(ctx, text)
})

export { composer as menuFeature }
