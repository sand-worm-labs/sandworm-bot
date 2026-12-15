import type { RuleKey } from '#root/alerts/rules.js'
import type { Context } from '#root/bot/context.js'
import { RULES } from '#root/alerts/rules.js'
import { alertCancelData, alertEditData, alertHintData, alertMuteData, alertOptionData, alertRemoveData, alertSaveData, watchTokenData, watchWalletData } from '#root/bot/callback-data/alerts.js'
import { menuData } from '#root/bot/callback-data/menu.js'
import { cancelDraft, editWatch, mute, pickOption, removeDraftWatch, saveDraft, showAlerts, watchToken, watchWallet } from '#root/bot/handlers/alerts.js'
import { logHandle } from '#root/bot/helpers/logging.js'
import { Composer } from 'grammy'

const composer = new Composer<Context>()

const feature = composer.chatType('private')

feature.command('alerts', logHandle('command-alerts'), showAlerts)

feature.callbackQuery(menuData.filter({ choice: 'alerts' }), logHandle('menu-alerts'), async (ctx) => {
  await ctx.answerCallbackQuery()
  return showAlerts(ctx)
})

feature.callbackQuery(watchTokenData.filter(), logHandle('alert-token'), async (ctx) => {
  const { network, address } = watchTokenData.unpack(ctx.callbackQuery.data)
  await ctx.answerCallbackQuery()
  return watchToken(ctx, network, address)
})

feature.callbackQuery(watchWalletData.filter(), logHandle('alert-wallet'), async (ctx) => {
  await ctx.answerCallbackQuery()
  return watchWallet(ctx, watchWalletData.unpack(ctx.callbackQuery.data).address)
})

// The setup card
feature.callbackQuery(alertHintData.filter(), (ctx) => {
  const { rule } = alertHintData.unpack(ctx.callbackQuery.data)
  return ctx.answerCallbackQuery(RULES[rule as RuleKey]?.hint)
})

feature.callbackQuery(alertOptionData.filter(), (ctx) => {
  const { draft, rule, option } = alertOptionData.unpack(ctx.callbackQuery.data)
  return pickOption(ctx, draft, rule as RuleKey, option)
})

feature.callbackQuery(alertSaveData.filter(), logHandle('alert-save'), ctx => saveDraft(ctx, alertSaveData.unpack(ctx.callbackQuery.data).draft))

feature.callbackQuery(alertCancelData.filter(), ctx => cancelDraft(ctx, alertCancelData.unpack(ctx.callbackQuery.data).draft))

feature.callbackQuery(alertRemoveData.filter(), logHandle('alert-remove'), ctx => removeDraftWatch(ctx, alertRemoveData.unpack(ctx.callbackQuery.data).draft))

// A saved watch, from the list or an alert
feature.callbackQuery(alertEditData.filter(), logHandle('alert-edit'), async (ctx) => {
  await ctx.answerCallbackQuery()
  return editWatch(ctx, alertEditData.unpack(ctx.callbackQuery.data).watch)
})

feature.callbackQuery(alertMuteData.filter(), logHandle('alert-mute'), (ctx) => {
  const { watch, hours } = alertMuteData.unpack(ctx.callbackQuery.data)
  return mute(ctx, watch, hours)
})

export { composer as alertsFeature }
