import type { Context } from '#root/bot/context.js'
import type { Status } from '#root/token-safety.js'
import { logHandle } from '#root/bot/helpers/logging.js'
import { examine, find, money, NETWORKS } from '#root/token-safety.js'
import { Composer, InlineKeyboard } from 'grammy'

const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const EVM_ADDRESS = /^0x[0-9a-f]{40}$/i
const MARKS: Record<Status, string> = { pass: '✅', warn: '⚠️', fail: '❌', unknown: '❔' }

// Token names are written by strangers, and replies are sent as HTML
export const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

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
  const keyboard = new InlineKeyboard().text('🔄 Check again', `check:${network}:${address}`)
  if (report.pool)
    keyboard.url('📈 Chart', `https://www.geckoterminal.com/${network}/pools/${report.pool}`)
  await ctx.reply(card(report), { reply_markup: keyboard })
}

export async function check(ctx: Context, query: string) {
  if (SOLANA_ADDRESS.test(query))
    return sendCard(ctx, 'solana', query)

  ctx.chatAction = 'typing'
  const matches = await find(query)
  // An EVM address says nothing about its network, so the search finds it
  if (EVM_ADDRESS.test(query)) {
    const same = matches.find(match => match.address.toLowerCase() === query.toLowerCase())
    return same ? sendCard(ctx, same.network, same.address) : ctx.reply('No token at that address on Base, Ethereum or BNB.')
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
