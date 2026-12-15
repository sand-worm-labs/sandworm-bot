import type { Context } from '#root/bot/context.js'
import { sendWithPicture } from '#root/bot/helpers/reply.js'
import { menuKeyboard } from '#root/bot/keyboards/menu.js'
import { welcomePicture } from '#root/images/cards.js'
import { tryImage } from '#root/images/render.js'

// The same for everyone, so it is drawn once
let welcome: Promise<Uint8Array | null> | undefined

export async function showWelcome(ctx: Context) {
  welcome ??= tryImage(welcomePicture)
  return sendWithPicture(ctx.api, ctx.chat!.id, await welcome, ctx.t('welcome'), { reply_markup: menuKeyboard() })
}

export function showHelp(ctx: Context) {
  return ctx.reply(ctx.t('help-text'), { reply_markup: menuKeyboard() })
}
