import type { Context } from '#root/bot/context.js'
import { showHelp, showWelcome } from '#root/bot/handlers/welcome.js'
import { logHandle } from '#root/bot/helpers/logging.js'
import { Composer } from 'grammy'

const composer = new Composer<Context>()

const feature = composer.chatType('private')

feature.command('start', logHandle('command-start'), showWelcome)

feature.command('help', logHandle('command-help'), showHelp)

export { composer as welcomeFeature }
