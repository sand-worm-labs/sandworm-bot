import type { Context } from '#root/bot/context.js'
import type { Status } from '#root/token-safety.js'
import { showWallet } from '#root/bot/features/wallet.js'
import { escape } from '#root/bot/format.js'
import { logHandle } from '#root/bot/helpers/logging.js'
import { chartLink } from '#root/bot/links.js'
import { sendWithPicture } from '#root/bot/photo.js'
import { EVM_ADDRESS, SOLANA_ADDRESS } from '#root/bot/route.js'
import { tokenPicture } from '#root/images/cards.js'
import { tryImage } from '#root/images/render.js'
import { examine, find, money, NETWORKS } from '#root/token-safety.js'
import { isMint } from '#root/wallet/solana.js'
import { Composer, InlineKeyboard } from 'grammy'

const MARKS: Record<Status, string> = { pass: '✅', warn: '⚠️', fail: '❌', unknown: '❔' }

// Problems first: they are what the reader came for
const ORDER: Status[] = ['fail', 'warn', 'pass', 'unknown']

function card(report: Awaited<ReturnType<typeof examine>>): string {
  const mark = report.score === null ? '❔' : report.score >= 80 ? '✅' : report.score >= 60 ? '⚠️' : '⛔️'
  const filled = Math.round((report.score ?? 0) / 10)
  const change = report.change === null ? '' : ` (${report.change >= 0 ? '🔼' : '🔽'} ${Math.abs(report.change).toFixed(1)}% today)`
  const price = report.price === null ? 'not reported' : `$${report.price.toLocaleString('en-US', { maximumSignificantDigits: 4, maximumFractionDigits: 20 })}`
  const checks = [...report.checks].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status))
  return [
    `🛡 <b>${escape(report.name)}</b> (${escape(report.symbol)}) on ${NETWORKS[report.network]}`,
    '',
    `${mark} <b>${report.verdict}</b>`,
    `${'▰'.repeat(filled)}${'▱'.repeat(10 - filled)}  <b>${report.score ?? '?'}</b>/100`,
    '',
    ...checks.map(check => `${MARKS[check.status]} ${check.title}: ${check.found}`),
    '',
    `💵 Price ${price}${change}`,
    `💧 Liquidity ${money(report.liquidity)}`,
    `📊 Volume ${money(report.volume)}, market cap ${money(report.marketCap)}`,
    '',
    '<i>A checklist, not financial advice. Data: CoinGecko.</i>',
  ].join('\n')
}

async function sendCard(ctx: Context, network: string, address: string) {
  ctx.chatAction = 'typing'
  const report = await examine(network, address)
  const keyboard = new InlineKeyboard().text('🔄 Check again', `check:${network}:${address}`).text('🔔 Alert me', `alert:${network}:${address}`)
  if (report.pool)
    keyboard.row().url('📈 Chart', chartLink(network, report.pool))
  const picture = await tryImage(() => tokenPicture(report))
  await sendWithPicture(ctx.api, ctx.chat!.id, picture, card(report), { reply_markup: keyboard })
}

export async function check(ctx: Context, query: string) {
  // A Solana address is a token's mint or a wallet
  if (SOLANA_ADDRESS.test(query)) {
    ctx.chatAction = 'typing'
    return await isMint(query) ? sendCard(ctx, 'solana', query) : showWallet(ctx, query)
  }

  ctx.chatAction = 'typing'
  const matches = await find(query)
  // An EVM address says nothing about its network, so the search finds it
  if (EVM_ADDRESS.test(query)) {
    const same = matches.find(match => match.address.toLowerCase() === query.toLowerCase())
    return same ? sendCard(ctx, same.network, same.address) : ctx.reply(ctx.t('wallet-solana-only'))
  }
  if (matches.length === 0)
    return ctx.reply('Nothing is trading under that name.')

  const keyboard = new InlineKeyboard()
  for (const match of matches)
    keyboard.text(`${match.symbol} on ${NETWORKS[match.network]}, ${money(match.volume)} traded today`, `check:${match.network}:${match.address}`).row()
  return ctx.reply('Which one? Copies of popular names are common.', { reply_markup: keyboard })
}

export async function answer(ctx: Context, work: () => Promise<unknown>) {
  try {
    await work()
  }
  catch (error) {
    ctx.logger.error(error)
    const isMissing = error instanceof Error && error.message.startsWith('CoinGecko 404')
    await ctx.reply(isMissing ? 'CoinGecko has no token at that address.' : 'Could not read CoinGecko just now. Try again in a moment.')
  }
}

const composer = new Composer<Context>()

const feature = composer.chatType('private')

feature.command('check', logHandle('command-check'), (ctx) => {
  const query = ctx.match.trim()
  if (!query)
    return ctx.reply('Send /check with a token name or address, like /check BONK')
  return answer(ctx, () => check(ctx, query))
})

// A pasted address needs no command
feature.hears([SOLANA_ADDRESS, EVM_ADDRESS], logHandle('pasted-address'), ctx => answer(ctx, () => check(ctx, ctx.msg.text ?? '')))

feature.callbackQuery(/^check:(\w+):(\w+)$/, logHandle('pick-token'), async (ctx) => {
  const [, network, address] = ctx.match as RegExpMatchArray
  await ctx.answerCallbackQuery()
  await answer(ctx, () => sendCard(ctx, network, address))
})

export { composer as checkFeature }
