#!/usr/bin/env tsx
/* eslint-disable antfu/no-top-level-await */

import type { PollingConfig, WebhookConfig } from '#root/config.js'
import type { RunnerHandle } from '@grammyjs/runner'
import process from 'node:process'
import { closeMemory, openMemory } from '#root/agent/memory.js'
import { createBot } from '#root/bot/index.js'
import { setProfile } from '#root/bot/profile.js'
import { startWorkers, stopWorkers } from '#root/bot/workers/index.js'
import { config } from '#root/config.js'
import { db, openDatabase } from '#root/db/index.js'
import { logger } from '#root/logger.js'
import { createServer, createServerManager } from '#root/server/index.js'
import { run } from '@grammyjs/runner'

async function startPolling(config: PollingConfig) {
  const bot = createBot(config.botToken, {
    config,
    logger,
  })
  let runner: undefined | RunnerHandle

  // In polling mode the server only answers the health check
  const serverManager = createServerManager(createServer({ bot, config, logger }), {
    host: config.serverHost,
    port: config.serverPort,
  })

  // graceful shutdown
  onShutdown(async () => {
    logger.info('Shutdown')
    stopWorkers()
    await runner?.stop()
    await serverManager.stop()
    await db.destroy()
    await closeMemory()
  })

  await Promise.all([
    bot.init(),
    bot.api.deleteWebhook(),
  ])
  await setProfile(bot, logger)
  await serverManager.start()

  // start bot
  runner = run(bot, {
    runner: {
      fetch: {
        allowed_updates: config.botAllowedUpdates,
      },
    },
  })

  logger.info({
    msg: 'Bot running...',
    username: bot.botInfo.username,
  })
  await startWorkers(bot.api)
}

async function startWebhook(config: WebhookConfig) {
  const bot = createBot(config.botToken, {
    config,
    logger,
  })
  const server = createServer({
    bot,
    config,
    logger,
  })
  const serverManager = createServerManager(server, {
    host: config.serverHost,
    port: config.serverPort,
  })

  // graceful shutdown
  onShutdown(async () => {
    logger.info('Shutdown')
    stopWorkers()
    await serverManager.stop()
    await db.destroy()
    await closeMemory()
  })

  // to prevent receiving updates before the bot is ready
  await bot.init()
  await setProfile(bot, logger)

  // start server
  const info = await serverManager.start()
  logger.info({
    msg: 'Server started',
    url: info.url,
  })

  // set webhook
  await bot.api.setWebhook(config.botWebhook, {
    allowed_updates: config.botAllowedUpdates,
    secret_token: config.botWebhookSecret,
  })
  logger.info({
    msg: 'Webhook was set',
    url: config.botWebhook,
  })
  await startWorkers(bot.api)
}

try {
  await openDatabase()
  await openMemory()
  if (config.isWebhookMode)
    await startWebhook(config)
  else if (config.isPollingMode)
    await startPolling(config)
}
catch (error) {
  logger.error(error)
  process.exit(1)
}

// Utils

function onShutdown(cleanUp: () => Promise<void>) {
  let isShuttingDown = false
  const handleShutdown = async () => {
    if (isShuttingDown)
      return
    isShuttingDown = true
    await cleanUp()
  }
  process.on('SIGINT', handleShutdown)
  process.on('SIGTERM', handleShutdown)
}
