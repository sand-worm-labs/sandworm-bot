import type { Context } from '#root/bot/context.js'
import { logHandle } from '#root/bot/helpers/logging.js'
import { Composer } from 'grammy'

const composer = new Composer<Context>()

const feature = composer.chatType('private')

feature.on('message', logHandle('unhandled-message'), (ctx) => {
  return ctx.reply(ctx.t('unhandled'))
})

// A button from an older message, whose code this version no longer reads
feature.on('callback_query', logHandle('unhandled-callback-query'), (ctx) => {
  return ctx.answerCallbackQuery(ctx.t('button-expired'))
})

export { composer as unhandledFeature }
