import type { Context } from '#root/bot/context.js'
import { modelData, pickedModel, providerModelsData, providersData, settingsData, settingsLiveData } from '#root/bot/callback-data/settings.js'
import { pickModel, showProviderModels, showProviders, showSettings, toggleLiveUpdates } from '#root/bot/handlers/settings.js'
import { logHandle } from '#root/bot/helpers/logging.js'
import { Composer } from 'grammy'

const composer = new Composer<Context>()

const feature = composer.chatType('private')

for (const command of ['settings', 'model'])
  feature.command(command, logHandle(`command-${command}`), showSettings)

feature.callbackQuery(settingsData.filter(), logHandle('settings'), async (ctx) => {
  await ctx.answerCallbackQuery()
  return showSettings(ctx)
})

feature.callbackQuery(settingsLiveData.filter(), logHandle('settings-live'), async (ctx) => {
  await ctx.answerCallbackQuery()
  return toggleLiveUpdates(ctx)
})

feature.callbackQuery(providersData.filter(), logHandle('model-makers'), async (ctx) => {
  await ctx.answerCallbackQuery()
  return showProviders(ctx, providersData.unpack(ctx.callbackQuery.data).page)
})

feature.callbackQuery(providerModelsData.filter(), logHandle('model-list'), async (ctx) => {
  await ctx.answerCallbackQuery()
  const { provider, page } = providerModelsData.unpack(ctx.callbackQuery.data)
  return showProviderModels(ctx, provider, page)
})

feature.callbackQuery(modelData.filter(), logHandle('model'), ctx => pickModel(ctx, pickedModel(ctx.callbackQuery.data)))

export { composer as settingsFeature }
