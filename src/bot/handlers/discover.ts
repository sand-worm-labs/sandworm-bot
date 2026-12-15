import type { Context } from '#root/bot/context.js'
import type { ListKind } from '#root/market/discover.js'
import { checkTokenData } from '#root/bot/callback-data/check.js'
import { escape } from '#root/bot/helpers/format.js'
import { sendWithPicture, withNote } from '#root/bot/helpers/reply.js'
import { listPicture } from '#root/images/cards.js'
import { tryImage } from '#root/images/render.js'
import { listTokens } from '#root/market/discover.js'
import { money } from '#root/market/token-safety.js'
import { InlineKeyboard } from 'grammy'

export function sendList(ctx: Context, kind: ListKind) {
  ctx.chatAction = 'typing'
  return withNote(ctx, ctx.t('list-looking'), () => listScreen(ctx, kind))
}

async function listScreen(ctx: Context, kind: ListKind) {
  const tokens = await listTokens(kind)
  const rows = tokens.map((token, index) => {
    const detail = kind === 'new'
      ? `${token.hoursOld}h old, ${money(token.volume)} traded, ${money(token.liquidity)} liquidity`
      : `${token.change >= 0 ? '🔼' : '🔽'} ${Math.abs(token.change).toFixed(0)}% today, ${money(token.volume)} traded`
    return `${index + 1}. <b>${escape(token.symbol)}</b>  ${detail}`
  })
  const keyboard = new InlineKeyboard()
  tokens.forEach((token, index) => keyboard.text(`${index + 1}. ${token.symbol}`, checkTokenData.pack({ network: 'solana', address: token.address })))
  const title = kind === 'new' ? '🆕 <b>Launched today on Solana</b>' : '📈 <b>Trending on Solana</b>'
  const picture = await tryImage(() => listPicture(kind, tokens))
  await sendWithPicture(ctx.api, ctx.chat!.id, picture, [title, '', ...rows, '', '<i>Tap one to check how safe it looks.</i>'].join('\n'), { reply_markup: keyboard.toFlowed(3) })
}
