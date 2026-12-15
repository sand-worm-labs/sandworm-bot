import type { Context } from '#root/bot/context.js'
import type { Status } from '#root/market/token-safety.js'
import { randomUUID } from 'node:crypto'
import { keepMessage } from '#root/agent/memory.js'
import { watchTokenData } from '#root/bot/callback-data/alerts.js'
import { checkTokenData } from '#root/bot/callback-data/check.js'
import { showWallet } from '#root/bot/handlers/wallet.js'
import { escape } from '#root/bot/helpers/format.js'
import { chartLink } from '#root/bot/helpers/links.js'
import { sendWithPicture, withNote } from '#root/bot/helpers/reply.js'
import { EVM_ADDRESS, SOLANA_ADDRESS } from '#root/bot/helpers/route.js'
import { tokenPicture } from '#root/images/cards.js'
import { tryImage } from '#root/images/render.js'
import { examine, find, money, NETWORKS } from '#root/market/token-safety.js'
import { isMint } from '#root/wallet/solana.js'
import { InlineKeyboard } from 'grammy'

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

export async function sendCard(ctx: Context, network: string, address: string) {
  ctx.chatAction = 'typing'
  const report = await examine(network, address)
  const keyboard = new InlineKeyboard()
    .text('🔄 Check again', checkTokenData.pack({ network, address }))
    .text('🔔 Alert me', watchTokenData.pack({ network, address }))
  if (report.pool)
    keyboard.row().url('📈 Chart', chartLink(network, report.pool))
  const picture = await tryImage(() => tokenPicture(report))
  const text = card(report)
  await sendWithPicture(ctx.api, ctx.chat!.id, picture, text, { reply_markup: keyboard })
  // The card is kept like every message; its address isn't on it, and the chat agent needs it to act on the token
  await keepMessage(ctx.from!.id, randomUUID(), 'assistant', `(The card above is for ${report.network} address ${report.address})`).catch(() => {})
}

export function check(ctx: Context, query: string) {
  ctx.chatAction = 'typing'
  return withNote(ctx, ctx.t('check-looking'), clear => lookUp(ctx, query, clear))
}

async function lookUp(ctx: Context, query: string, clear: () => Promise<void>) {
  // A Solana address is a token's mint or a wallet, whose screen says it is reading
  if (SOLANA_ADDRESS.test(query)) {
    if (await isMint(query))
      return sendCard(ctx, 'solana', query)
    await clear()
    return showWallet(ctx, query)
  }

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
    keyboard.text(`${match.symbol} on ${NETWORKS[match.network]}, ${money(match.volume)} traded today`, checkTokenData.pack({ network: match.network, address: match.address })).row()
  return ctx.reply('Which one? Copies of popular names are common.', { reply_markup: keyboard })
}

// Work that reads CoinGecko, with its failures said plainly
export async function withMarketData(ctx: Context, work: () => Promise<unknown>) {
  try {
    await work()
  }
  catch (error) {
    ctx.logger.error(error)
    const isMissing = error instanceof Error && error.message.startsWith('CoinGecko 404')
    await ctx.reply(isMissing ? 'CoinGecko has no token at that address.' : 'Could not read CoinGecko just now. Try again in a moment.')
  }
}
