import type { Context } from '#root/bot/context.js'
import path from 'node:path'
import process from 'node:process'
import { logHandle } from '#root/bot/helpers/logging.js'
import { menuKeyboard } from '#root/bot/keyboards/menu.js'
import { Composer, InputFile } from 'grammy'

const BANNER = path.resolve(process.cwd(), 'assets/banner.png')

const composer = new Composer<Context>()

const feature = composer.chatType('private')

feature.command('start', logHandle('command-start'), ctx =>
  ctx.replyWithPhoto(new InputFile(BANNER), { caption: ctx.t('welcome'), reply_markup: menuKeyboard() }))

feature.command('help', logHandle('command-help'), ctx => ctx.reply(ctx.t('help-text'), { reply_markup: menuKeyboard() }))

export { composer as welcomeFeature }
