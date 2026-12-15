import type { Context } from '#root/bot/context.js'
import { logHandle } from '#root/bot/helpers/logging.js'
import { menuKeyboard } from '#root/bot/keyboards/menu.js'
import { sendWithPicture } from '#root/bot/photo.js'
import { welcomePicture } from '#root/images/cards.js'
import { tryImage } from '#root/images/render.js'
import { Composer } from 'grammy'

// The same for everyone, so it is drawn once
let welcome: Promise<Uint8Array | null> | undefined

const composer = new Composer<Context>()

const feature = composer.chatType('private')

feature.command('start', logHandle('command-start'), async (ctx) => {
  welcome ??= tryImage(welcomePicture)
  return sendWithPicture(ctx.api, ctx.chat.id, await welcome, ctx.t('welcome'), { reply_markup: menuKeyboard() })
})

feature.command('help', logHandle('command-help'), ctx => ctx.reply(ctx.t('help-text'), { reply_markup: menuKeyboard() }))

export { composer as welcomeFeature }
