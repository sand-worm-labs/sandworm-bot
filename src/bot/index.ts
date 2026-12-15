import type { Context, SessionData } from '#root/bot/context.js'
import type { Config } from '#root/config.js'
import type { Logger } from '#root/logger.js'
import type { BotConfig, Transformer } from 'grammy'
import { agentFeature } from '#root/bot/features/agent.js'
import { alertsFeature } from '#root/bot/features/alerts.js'
import { checkFeature } from '#root/bot/features/check.js'
import { discoverFeature } from '#root/bot/features/discover.js'
import { languageFeature } from '#root/bot/features/language.js'
import { loginFeature } from '#root/bot/features/login.js'
import { menuFeature } from '#root/bot/features/menu.js'
import { notebooksFeature } from '#root/bot/features/notebooks.js'
import { researchFeature } from '#root/bot/features/research.js'
import { settingsFeature } from '#root/bot/features/settings.js'
import { unhandledFeature } from '#root/bot/features/unhandled.js'
import { walletFeature } from '#root/bot/features/wallet.js'
import { welcomeFeature } from '#root/bot/features/welcome.js'
import { errorHandler } from '#root/bot/handlers/error.js'
import { i18n, isMultipleLocales } from '#root/bot/i18n.js'
import { session } from '#root/bot/middlewares/session.js'
import { telegramAccount } from '#root/bot/middlewares/telegram-account.js'
import { keepIncoming, keepOutgoing } from '#root/bot/middlewares/transcript.js'
import { unblock } from '#root/bot/middlewares/unblock.js'
import { updateLogger } from '#root/bot/middlewares/update-logger.js'
import { autoChatAction } from '@grammyjs/auto-chat-action'
import { hydrate } from '@grammyjs/hydrate'
import { hydrateReply, parseMode } from '@grammyjs/parse-mode'
import { sequentialize } from '@grammyjs/runner'
import { HttpError, MemorySessionStorage, Bot as TelegramBot } from 'grammy'

interface Dependencies {
  config: Config
  logger: Logger
}

// A dropped connection's error holds the request address, and the address holds the bot token. Keep only the cause.
const hideToken: Transformer = async (send, method, payload, signal) => {
  try {
    return await send(method, payload, signal)
  }
  catch (error) {
    if (error instanceof HttpError)
      throw new HttpError(error.message, (error.error as { code?: string }).code ?? 'network error')
    throw error
  }
}

function getSessionKey(ctx: Omit<Context, 'session'>) {
  return ctx.chat?.id.toString()
}

export function createBot(token: string, dependencies: Dependencies, botConfig?: BotConfig<Context>) {
  const {
    config,
    logger,
  } = dependencies

  const bot = new TelegramBot<Context>(token, botConfig)

  bot.use(async (ctx, next) => {
    ctx.config = config
    ctx.logger = logger.child({
      update_id: ctx.update.update_id,
    })

    await next()
  })

  const protectedBot = bot.errorBoundary(errorHandler)

  // Middlewares
  bot.api.config.use(hideToken)
  bot.api.config.use(parseMode('HTML'))
  bot.api.config.use(keepOutgoing)

  if (config.isPollingMode)
    protectedBot.use(sequentialize(getSessionKey))
  if (config.isDebug)
    protectedBot.use(updateLogger())
  protectedBot.use(autoChatAction(bot.api))
  protectedBot.use(hydrateReply)
  protectedBot.use(hydrate())
  protectedBot.use(session({
    getSessionKey,
    storage: new MemorySessionStorage<SessionData>(),
  }))
  protectedBot.use(i18n)
  protectedBot.use(unblock())
  protectedBot.use(telegramAccount())
  protectedBot.use(keepIncoming)

  // Handlers
  // The OAuth callback finishes through /start before the welcome menu sees it.
  protectedBot.use(loginFeature)
  protectedBot.use(welcomeFeature)
  protectedBot.use(checkFeature)
  protectedBot.use(discoverFeature)
  protectedBot.use(researchFeature)
  protectedBot.use(agentFeature)
  protectedBot.use(alertsFeature)
  protectedBot.use(walletFeature)
  protectedBot.use(notebooksFeature)
  protectedBot.use(settingsFeature)
  if (isMultipleLocales)
    protectedBot.use(languageFeature)
  // Catches typed messages, so it comes after every command
  protectedBot.use(menuFeature)

  // must be the last handler
  protectedBot.use(unhandledFeature)

  return bot
}

export type Bot = ReturnType<typeof createBot>
