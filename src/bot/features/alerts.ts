import type { AlertEvent } from '#root/alerts/engine.js'
import type { RuleKey, Rules } from '#root/alerts/rules.js'
import type { Watch } from '#root/alerts/watches.js'
import type { Context } from '#root/bot/context.js'
import type { AlertScene } from '#root/images/cards.js'
import type { Api } from 'grammy'
import { randomBytes } from 'node:crypto'
import { mainPool, startAlerts } from '#root/alerts/engine.js'
import { describe, LIMITS, RULES, TOKEN_RULES, WALLET_RULES } from '#root/alerts/rules.js'
import { countWatches, findWatch, getWatch, muteWatch, removeWatch, saveWatch, watchesOf } from '#root/alerts/watches.js'
import { researchButton } from '#root/bot/features/research.js'
import { ago, clock, escape, percent, quantity, shortAddress, usd } from '#root/bot/format.js'
import { logHandle } from '#root/bot/helpers/logging.js'
import { accountLink, chartLink, txLink } from '#root/bot/links.js'
import { notify } from '#root/bot/notify.js'
import { alertPicture } from '#root/images/cards.js'
import { tryImage } from '#root/images/render.js'
import { tokenInfo } from '#root/prices.js'
import { NETWORKS } from '#root/token-safety.js'
import { timeZoneOf } from '#root/users.js'
import { movements } from '#root/wallet/solana.js'
import { quoteName } from '#root/wallet/trades.js'
import { Composer, InlineKeyboard } from 'grammy'

// A setup card being filled in. Kept for an hour; the saved watch lives in the database.
interface Draft {
  telegramId: number
  kind: Watch['kind']
  network: string
  address: string
  label: string
  rules: Rules
  watchId?: number
  expires: number
}

const drafts = new Map<string, Draft>()

function heading(draft: Pick<Draft, 'kind' | 'network' | 'label'>) {
  return draft.kind === 'wallet' ? `👛 <b>${escape(draft.label)}</b>` : `<b>${escape(draft.label)}</b> · ${NETWORKS[draft.network]}`
}

function setupText(draft: Draft) {
  const rules = draft.kind === 'token' ? TOKEN_RULES : WALLET_RULES
  return [
    `🔔 <b>${draft.watchId ? 'Change alerts' : 'Alerts'}</b> for ${heading(draft)}`,
    'Pick what to hear about. Tap a level again to turn it off.',
    '',
    ...rules.map(rule => `${RULES[rule].label}: ${RULES[rule].hint.toLowerCase()}`),
  ].join('\n')
}

function setupKeyboard(id: string, draft: Draft) {
  const keyboard = new InlineKeyboard()
  for (const rule of draft.kind === 'token' ? TOKEN_RULES : WALLET_RULES) {
    keyboard.text(RULES[rule].label, `ahint:${rule}`)
    RULES[rule].options.forEach((value, index) => {
      const chosen = draft.rules[rule] === value
      keyboard.text(`${chosen ? '✓ ' : ''}${RULES[rule].option(value)}`, `aset:${id}:${rule}:${index}`)
    })
    keyboard.row()
  }
  keyboard.text(draft.watchId ? '✅ Save' : '✅ Start watching', `asave:${id}`).text('Cancel', `acancel:${id}`)
  if (draft.watchId)
    keyboard.row().text('🗑 Remove these alerts', `adel:${id}`)
  return keyboard
}

async function openSetup(ctx: Context, target: Omit<Draft, 'rules' | 'expires' | 'telegramId'>) {
  const telegramId = ctx.from!.id
  const existing = await findWatch(telegramId, target.kind, target.network, target.address)
  for (const [key, draft] of drafts) {
    if (draft.expires < Date.now())
      drafts.delete(key)
  }
  const id = randomBytes(5).toString('hex')
  const draft: Draft = { ...target, telegramId, rules: existing?.rules ?? {}, watchId: existing?.id, expires: Date.now() + 3_600_000 }
  drafts.set(id, draft)
  return ctx.reply(setupText(draft), { reply_markup: setupKeyboard(id, draft) })
}

function draftOf(ctx: Context, id: string) {
  const draft = drafts.get(id)
  return draft && draft.telegramId === ctx.from?.id && draft.expires > Date.now() ? draft : undefined
}

async function save(ctx: Context, draft: Draft) {
  const telegramId = ctx.from!.id
  if (!draft.watchId && await countWatches(telegramId, draft.kind) >= LIMITS[draft.kind])
    return ctx.t('alerts-full', { limit: LIMITS[draft.kind] })
  // A wallet is watched from its newest transaction on; a token's sells are read from its busiest pool
  const cursor = draft.kind === 'wallet' && !draft.watchId ? (await movements(draft.address, { limit: 1 })).newest ?? null : null
  const pool = draft.kind === 'token' ? await mainPool(draft.network, draft.address).catch(() => null) : null
  await saveWatch({ telegramId, kind: draft.kind, network: draft.network, address: draft.address, label: draft.label, pool, rules: draft.rules, cursor })
  return null
}

function watchLine(watch: Watch, index: number, timeZone?: string) {
  const mute = watch.mutedUntil > Date.now() ? `\n   🔕 muted until ${clock(watch.mutedUntil, timeZone)}` : ''
  return `${index + 1}. ${heading(watch)}\n   ${describe(watch.rules)}${mute}`
}

export async function showAlerts(ctx: Context) {
  const watches = await watchesOf(ctx.from!.id)
  if (!watches.length)
    return ctx.reply(ctx.t('alerts-empty'))
  const timeZone = await timeZoneOf(ctx.from!.id)
  const keyboard = new InlineKeyboard()
  watches.forEach((watch, index) => keyboard.text(`⚙️ ${index + 1}. ${watch.label}`, `aedit:${watch.id}`))
  const text = [`🔔 <b>Your alerts</b>`, '', ...watches.map((watch, index) => watchLine(watch, index, timeZone)), '', ctx.t('alerts-hint')].join('\n')
  return ctx.reply(text, { reply_markup: keyboard.toFlowed(2) })
}

// Opens the setup card for a token, from a check card or a typed command
export async function watchToken(ctx: Context, network: string, address: string) {
  const info = (await tokenInfo(network, [address])).get(address)
  return openSetup(ctx, { kind: 'token', network, address, label: info?.symbol ?? shortAddress(address) })
}

export function watchWallet(ctx: Context, address: string) {
  return openSetup(ctx, { kind: 'wallet', network: 'solana', address, label: shortAddress(address) })
}

// What happened, in a few lines
function eventText(watch: Watch, event: AlertEvent) {
  const label = escape(watch.label)
  const price = (value: number) => `$${quantity(value)}`
  switch (event.rule) {
    case 'fall':
    case 'jump':
      return [
        `${event.rule === 'fall' ? '📉' : '📈'} <b>${label} ${event.rule === 'fall' ? 'down' : 'up'} ${percent(event.size)}</b> in the last hour`,
        `${price(event.from)} → ${price(event.to)}`,
        event.liquidity ? `💧 Liquidity ${usd(event.liquidity)}` : '',
      ]
    case 'drain':
      return [`💧 <b>${percent(event.size)} of ${label}'s liquidity pulled</b> in the last hour`, `${usd(event.from)} → ${usd(event.to)} in its pools`]
    case 'sell': {
      const who = event.holder ? `, the #${event.holder.rank} holder (${event.holder.share.toFixed(1)}% of supply)` : ''
      return [
        `${event.holder ? '👥' : '🐋'} <b>Sold ${usd(event.usd)} of ${label}</b>`,
        `${quantity(event.amount)} ${label} by <a href="${accountLink(watch.network, event.seller)}">${shortAddress(event.seller)}</a>${who} · ${ago(event.time)}`,
      ]
    }
    case 'trade': {
      const [first, second] = event.trades
      const amount = (value: number | null) => (value === null ? '' : `${usd(value)} of `)
      if (second)
        return [`👛 <b>${label} swapped ${amount(first.usd)}${escape(first.symbol)} for ${escape(second.symbol)}</b>`, ago(event.time)]
      const paid = first.quote ? `${first.side === 'buy' ? 'Paid' : 'Got'} ${quantity(first.quote.amount)} ${quoteName(first.quote.mint)}` : ''
      return [`👛 <b>${label} ${first.side === 'buy' ? 'bought' : 'sold'} ${amount(first.usd)}${escape(first.symbol)}</b>`, [paid, ago(event.time)].filter(Boolean).join(' · ')]
    }
  }
}

function eventQuestion(watch: Watch, event: AlertEvent) {
  const token = `${watch.label} (${NETWORKS[watch.network]}, ${watch.address})`
  if (event.rule === 'fall' || event.rule === 'jump')
    return `Why did ${token} ${event.rule === 'fall' ? 'fall' : 'rise'} ${Math.round(event.size * 100)}% in the last hour?`
  if (event.rule === 'drain')
    return `Who pulled liquidity from ${token} in the last hour, and is it a rug pull?`
  if (event.rule === 'sell')
    return `Wallet ${event.seller} just sold ${usd(event.usd)} of ${token}. Who is this seller and what else are they doing?`
  return `What is the Solana wallet ${watch.address} doing? Look at its latest trades.`
}

function eventKeyboard(watch: Watch, event: AlertEvent) {
  const keyboard = new InlineKeyboard()
  if (watch.kind === 'token') {
    keyboard.text('🛡 Check', `check:${watch.network}:${watch.address}`)
    if (watch.pool)
      keyboard.url('📈 Chart', chartLink(watch.network, watch.pool))
  }
  if (event.rule === 'sell' && watch.network === 'solana')
    keyboard.text('👛 Seller', `wallet:${event.seller}`)
  if (event.rule === 'trade') {
    const bought = event.trades.find(trade => trade.side === 'buy' && trade.symbol !== 'SOL')
    if (bought)
      keyboard.text(`🛡 ${bought.symbol}`, `check:solana:${bought.mint}`)
    keyboard.text('👛 Wallet', `wallet:${watch.address}`)
  }
  if (event.rule === 'sell' || event.rule === 'trade')
    keyboard.url('🔎 Transaction', txLink(watch.network, event.tx))
  keyboard.row().text(watch.kind === 'token' ? '🔬 Why?' : '🔬 Research it', researchButton(eventQuestion(watch, event), true))
  return keyboard.row().text('🔕 1h', `amute:${watch.id}:1`).text('🔕 24h', `amute:${watch.id}:24`).text('⚙️ Change', `aedit:${watch.id}`)
}

// The alert as a picture: the hour's line for a move, the headline for a trade
function eventScene(watch: Watch, event: AlertEvent): AlertScene {
  const base = { label: watch.label, network: watch.network }
  switch (event.rule) {
    case 'fall':
    case 'jump':
      return { ...base, kind: 'move', what: 'price', change: event.rule === 'fall' ? -event.size : event.size, history: event.history, now: `$${quantity(event.to)} now` }
    case 'drain':
      return { ...base, kind: 'move', what: 'liquidity', change: -event.size, history: event.history, now: `${usd(event.to)} now` }
    case 'sell': {
      const tags = event.holder ? [`Top-20 holder #${event.holder.rank}`, `${event.holder.share.toFixed(1)}% of supply`] : ['Large sell']
      return { ...base, kind: 'trade', headline: `Sold ${usd(event.usd)} of ${watch.label}`, detail: `${quantity(event.amount)} ${watch.label} by ${shortAddress(event.seller)}, ${ago(event.time)}`, tags }
    }
    case 'trade': {
      const [first, second] = event.trades
      const amount = first.usd === null ? '' : `${usd(first.usd)} of `
      const headline = second ? `Swapped ${amount}${first.symbol}` : `${first.side === 'buy' ? 'Bought' : 'Sold'} ${amount}${first.symbol}`
      const detail = second ? `for ${second.symbol}, ${ago(event.time)}` : `${first.quote ? `${quantity(first.quote.amount)} ${quoteName(first.quote.mint)}, ` : ''}${ago(event.time)}`
      return { ...base, kind: 'trade', headline, detail, tags: [`Wallet ${watch.label}`] }
    }
  }
}

export function runAlerts(api: Api) {
  startAlerts(async (watch, event) => {
    const lines = [watch.kind === 'token' ? `🔔 ${heading(watch)}` : '', ...eventText(watch, event)].filter(Boolean)
    const picture = await tryImage(() => alertPicture(eventScene(watch, event)))
    await notify(api, watch.telegramId, lines.join('\n'), { reply_markup: eventKeyboard(watch, event) }, picture)
  })
}

const composer = new Composer<Context>()

const feature = composer.chatType('private')

feature.command('alerts', logHandle('command-alerts'), showAlerts)

feature.callbackQuery('menu:alerts', logHandle('menu-alerts'), async (ctx) => {
  await ctx.answerCallbackQuery()
  return showAlerts(ctx)
})

feature.callbackQuery(/^alert:(\w+):(\w+)$/, logHandle('alert-token'), async (ctx) => {
  const [, network, address] = ctx.match as RegExpMatchArray
  await ctx.answerCallbackQuery()
  return watchToken(ctx, network, address)
})

feature.callbackQuery(/^wwatch:(\w+)$/, logHandle('alert-wallet'), async (ctx) => {
  await ctx.answerCallbackQuery()
  return watchWallet(ctx, (ctx.match as RegExpMatchArray)[1])
})

feature.callbackQuery(/^ahint:(\w+)$/, ctx => ctx.answerCallbackQuery(RULES[(ctx.match as RegExpMatchArray)[1] as RuleKey]?.hint))

feature.callbackQuery(/^aset:(\w+):(\w+):(\d+)$/, async (ctx) => {
  const [, id, rule, index] = ctx.match as RegExpMatchArray
  const draft = draftOf(ctx, id)
  if (!draft)
    return ctx.answerCallbackQuery(ctx.t('alerts-expired'))
  const value = RULES[rule as RuleKey].options[Number(index)]
  if (draft.rules[rule as RuleKey] === value)
    delete draft.rules[rule as RuleKey]
  else
    draft.rules[rule as RuleKey] = value
  await ctx.answerCallbackQuery()
  return ctx.editMessageReplyMarkup({ reply_markup: setupKeyboard(id, draft) })
})

feature.callbackQuery(/^asave:(\w+)$/, logHandle('alert-save'), async (ctx) => {
  const id = (ctx.match as RegExpMatchArray)[1]
  const draft = draftOf(ctx, id)
  if (!draft)
    return ctx.answerCallbackQuery(ctx.t('alerts-expired'))
  if (!Object.keys(draft.rules).length)
    return ctx.answerCallbackQuery(ctx.t('alerts-pick'))
  await ctx.answerCallbackQuery()
  const refused = await save(ctx, draft)
  if (refused)
    return ctx.reply(refused)
  drafts.delete(id)
  return ctx.editMessageText(`🔔 Watching ${heading(draft)}\nYou'll hear when ${describe(draft.rules)}.\n\n${ctx.t('alerts-manage')}`)
})

feature.callbackQuery(/^acancel:(\w+)$/, async (ctx) => {
  drafts.delete((ctx.match as RegExpMatchArray)[1])
  await ctx.answerCallbackQuery()
  return ctx.deleteMessage()
})

feature.callbackQuery(/^adel:(\w+)$/, logHandle('alert-remove'), async (ctx) => {
  const id = (ctx.match as RegExpMatchArray)[1]
  const draft = draftOf(ctx, id)
  await ctx.answerCallbackQuery()
  if (!draft?.watchId)
    return ctx.editMessageText(ctx.t('alerts-expired'))
  await removeWatch(draft.watchId, ctx.from.id)
  drafts.delete(id)
  return ctx.editMessageText(`🗑 No more alerts for ${heading(draft)}.`)
})

feature.callbackQuery(/^aedit:(\d+)$/, logHandle('alert-edit'), async (ctx) => {
  await ctx.answerCallbackQuery()
  const watch = await getWatch(Number((ctx.match as RegExpMatchArray)[1]), ctx.from.id)
  if (!watch)
    return ctx.reply(ctx.t('alerts-gone'))
  const { kind, network, address, label } = watch
  return openSetup(ctx, { kind, network, address, label })
})

feature.callbackQuery(/^amute:(\d+):(\d+)$/, logHandle('alert-mute'), async (ctx) => {
  const [, id, hours] = ctx.match as RegExpMatchArray
  const watch = await getWatch(Number(id), ctx.from.id)
  if (!watch)
    return ctx.answerCallbackQuery(ctx.t('alerts-gone'))
  const until = Date.now() + Number(hours) * 3_600_000
  await muteWatch(watch.id, ctx.from.id, until)
  return ctx.answerCallbackQuery(`🔕 ${watch.label} muted until ${clock(until, await timeZoneOf(ctx.from.id))}`)
})

export { composer as alertsFeature }
