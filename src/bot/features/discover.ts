import type { Context } from '#root/bot/context.js'
import type { ListKind } from '#root/market/discover.js'
import { listData } from '#root/bot/callback-data/check.js'
import { withMarketData } from '#root/bot/handlers/check.js'
import { sendList } from '#root/bot/handlers/discover.js'
import { logHandle } from '#root/bot/helpers/logging.js'
import { Composer } from 'grammy'

const composer = new Composer<Context>()

const feature = composer.chatType('private')

for (const kind of ['trending', 'new'] as const)
  feature.command(kind, logHandle(`command-${kind}`), ctx => withMarketData(ctx, () => sendList(ctx, kind)))

feature.callbackQuery(listData.filter(), logHandle('list'), async (ctx) => {
  const { kind } = listData.unpack(ctx.callbackQuery.data)
  await ctx.answerCallbackQuery()
  await withMarketData(ctx, () => sendList(ctx, kind as ListKind))
})

export { composer as discoverFeature }
