import type { Context } from '#root/bot/context.js'
import type { ListKind } from '#root/discover.js'
import { answer } from '#root/bot/features/check.js'
import { escape } from '#root/bot/format.js'
import { logHandle } from '#root/bot/helpers/logging.js'
import { sendWithPicture } from '#root/bot/photo.js'
import { listTokens } from '#root/discover.js'
import { listPicture } from '#root/images/cards.js'
import { tryImage } from '#root/images/render.js'
import { money } from '#root/token-safety.js'
import { Composer, InlineKeyboard } from 'grammy'

export async function sendList(ctx: Context, kind: ListKind) {
  ctx.chatAction = 'typing'
  const tokens = await listTokens(kind)
  const rows = tokens.map((token, index) => {
    const detail = kind === 'new'
      ? `${token.hoursOld}h old, ${money(token.volume)} traded, ${money(token.liquidity)} liquidity`
      : `${token.change >= 0 ? '🔼' : '🔽'} ${Math.abs(token.change).toFixed(0)}% today, ${money(token.volume)} traded`
    return `${index + 1}. <b>${escape(token.symbol)}</b>  ${detail}`
  })
  const keyboard = new InlineKeyboard()
  tokens.forEach((token, index) => keyboard.text(`${index + 1}. ${token.symbol}`, `check:solana:${token.address}`))
  const title = kind === 'new' ? '🆕 <b>Launched today on Solana</b>' : '📈 <b>Trending on Solana</b>'
  const picture = await tryImage(() => listPicture(kind, tokens))
  await sendWithPicture(ctx.api, ctx.chat!.id, picture, [title, '', ...rows, '', '<i>Tap one to check how safe it looks.</i>'].join('\n'), { reply_markup: keyboard.toFlowed(3) })
}

const composer = new Composer<Context>()

const feature = composer.chatType('private')

feature.command('trending', logHandle('command-trending'), ctx => answer(ctx, () => sendList(ctx, 'trending')))

feature.command('new', logHandle('command-new'), ctx => answer(ctx, () => sendList(ctx, 'new')))

feature.callbackQuery(/^list:(trending|new)$/, logHandle('list'), async (ctx) => {
  const [, kind] = ctx.match as RegExpMatchArray
  await ctx.answerCallbackQuery()
  await answer(ctx, () => sendList(ctx, kind as ListKind))
})

export { composer as discoverFeature }
