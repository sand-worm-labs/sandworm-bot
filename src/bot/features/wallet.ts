import type { Context } from '#root/bot/context.js'
import type { PricedTrade, WalletReport } from '#root/wallet/report.js'
import { findWatch } from '#root/alerts/watches.js'
import { researchButton } from '#root/bot/features/research.js'
import { ago, escape, quantity, shortAddress, signed, span, usd } from '#root/bot/format.js'
import { logHandle } from '#root/bot/helpers/logging.js'
import { accountLink } from '#root/bot/links.js'
import { sendWithPicture } from '#root/bot/photo.js'
import { SOLANA_ADDRESS } from '#root/bot/route.js'
import { walletPicture } from '#root/images/cards.js'
import { tryImage } from '#root/images/render.js'
import { walletReport } from '#root/wallet/report.js'
import { Composer, InlineKeyboard } from 'grammy'

const SHOWN = 8
const reports = new Map<string, { at: number, report: Promise<WalletReport> }>()

// One reading per wallet a minute, however many people ask
function read(address: string, fresh: boolean) {
  const cached = reports.get(address)
  if (fresh || !cached || cached.at < Date.now() - 60_000) {
    const report = walletReport(address)
    reports.set(address, { at: Date.now(), report })
    report.catch(() => reports.delete(address))
  }
  return reports.get(address)!.report
}

function tradeLine(trade: PricedTrade) {
  const value = trade.usd === null ? '' : ` ${usd(trade.usd)}`
  const since = trade.since === null ? '' : `, now ${signed(trade.since)}`
  const verb = trade.side === 'buy' ? '🛒 Bought' : '💸 Sold'
  const swap = trade.otherSymbol ? ` for ${escape(trade.otherSymbol)}` : ''
  return `${verb} <b>${escape(trade.symbol)}</b>${value}${swap} · ${ago(trade.time)}${since}`
}

function outcomeLines(report: WalletReport) {
  const lines = []
  if (report.buys.count)
    lines.push(`🛒 ${report.buys.count} buys: ${report.buys.up} worth more now, ${report.buys.count - report.buys.up} worth less`)
  if (report.sells.count)
    lines.push(`💸 ${report.sells.count} sells: ${report.sells.fellAfter} before the price fell, ${report.sells.count - report.sells.fellAfter} before it rose`)
  if (report.realized)
    lines.push(`💵 Sold for ${report.realized.usd >= 0 ? 'a profit' : 'a loss'} of ${usd(Math.abs(report.realized.usd))} on ${report.realized.tokens} token${report.realized.tokens > 1 ? 's' : ''} bought in this window`)
  if (report.open) {
    const change = report.open.value / report.open.cost - 1
    lines.push(`📦 Still holding ${report.open.tokens} of the tokens it bought: paid ${usd(report.open.cost)}, worth ${usd(report.open.value)} (${signed(change)})`)
  }
  return lines
}

export function walletCard(report: WalletReport, pictured = false) {
  const holdings = report.holdings.slice(0, SHOWN).map(holding => `${escape(holding.symbol)} ${quantity(holding.amount)} · <b>${usd(holding.value)}</b>`)
  const more = report.holdings.length > SHOWN ? `…and ${report.holdings.length - SHOWN} more` : ''
  const unpriced = report.unpriced ? ` (+${report.unpriced} without a price)` : ''
  const trades = report.trades.slice(0, SHOWN).map(tradeLine)
  const outcome = outcomeLines(report)
  return [
    `👛 <b>Wallet ${shortAddress(report.address)}</b> · Solana`,
    `💰 <b>${usd(report.total)}</b> in ${report.holdings.length} tokens${unpriced}`,
    '',
    ...(pictured ? [] : holdings.length ? ['<b>Holds</b>', ...holdings, more] : ['Holds nothing CoinGecko can price.']),
    '',
    ...(trades.length ? [`<b>Recent trades</b>, ${report.trades.length} in the past ${span(report.oldest!)}`, ...trades] : ['No trades in its latest transactions.']),
    ...(outcome.length ? ['', '<b>How they turned out</b>', ...outcome] : []),
    '',
    '<i>"Now" compares the price paid with today\'s. Prices: CoinGecko.</i>',
  ].filter((line, index, lines) => line || lines[index - 1]).join('\n')
}

async function walletKeyboard(ctx: Context, address: string) {
  const watching = await findWatch(ctx.from!.id, 'wallet', 'solana', address)
  const question = `What is the Solana wallet ${address} doing? Look at what it holds, its recent trades and whether they made money.`
  return new InlineKeyboard()
    .text('🔄 Refresh', `wallet:${address}:fresh`)
    .text(watching ? '🔔 Watching' : '🔔 Watch', watching ? `aedit:${watching.id}` : `wwatch:${address}`)
    .row()
    .text('🔬 Research this wallet', researchButton(question, false))
    .row()
    .url('🔎 Solscan', accountLink('solana', address))
}

export async function showWallet(ctx: Context, address: string, fresh = false) {
  const status = await ctx.reply(ctx.t('wallet-reading'))
  ctx.chatAction = 'typing'
  try {
    const report = await read(address, fresh)
    const picture = await tryImage(() => walletPicture(report))
    // A text message cannot become a photo, so the "reading" note makes way for it
    await ctx.api.deleteMessage(status.chat.id, status.message_id).catch(() => {})
    return await sendWithPicture(ctx.api, status.chat.id, picture, walletCard(report, Boolean(picture)), { reply_markup: await walletKeyboard(ctx, address) })
  }
  catch (error) {
    ctx.logger.error(error)
    return ctx.api.editMessageText(status.chat.id, status.message_id, ctx.t('wallet-failed'))
  }
}

export function askForWallet(ctx: Context) {
  ctx.session.asking = 'wallet'
  return ctx.reply(ctx.t('wallet-ask'))
}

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

feature.callbackQuery('menu:wallet', logHandle('menu-wallet'), async (ctx) => {
  await ctx.answerCallbackQuery()
  return askForWallet(ctx)
})

feature.callbackQuery(/^wallet:(\w+)(:fresh)?$/, logHandle('wallet'), async (ctx) => {
  const [, address, fresh] = ctx.match as RegExpMatchArray
  await ctx.answerCallbackQuery()
  return showWallet(ctx, address, Boolean(fresh))
})

export { composer as walletFeature }
