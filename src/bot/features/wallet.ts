import type { Context } from '#root/bot/context.js'
import { menuData } from '#root/bot/callback-data/menu.js'
import { walletData } from '#root/bot/callback-data/wallet.js'
import { askForWallet, showWallet } from '#root/bot/handlers/wallet.js'
import { logHandle } from '#root/bot/helpers/logging.js'
import { SOLANA_ADDRESS } from '#root/bot/helpers/route.js'
import { Composer } from 'grammy'

const composer = new Composer<Context>()

const feature = composer.chatType('private')

feature.command('wallet', logHandle('command-wallet'), (ctx) => {
  const address = ctx.match.trim()
  if (!address)
    return askForWallet(ctx)
  if (!SOLANA_ADDRESS.test(address))
    return ctx.reply(ctx.t('wallet-solana-only'))
  return showWallet(ctx, address)
})

feature.callbackQuery(menuData.filter({ choice: 'wallet' }), logHandle('menu-wallet'), async (ctx) => {
  await ctx.answerCallbackQuery()
  return askForWallet(ctx)
})

feature.callbackQuery(walletData.filter(), logHandle('wallet'), async (ctx) => {
  const { address, fresh } = walletData.unpack(ctx.callbackQuery.data)
  await ctx.answerCallbackQuery()
  return showWallet(ctx, address, fresh)
})

export { composer as walletFeature }
