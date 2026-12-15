// Sends each alert the engine raises: a few lines, a picture, and buttons to look further
import type { AlertEvent } from '#root/alerts/engine.js'
import type { Watch } from '#root/alerts/watches.js'
import type { AlertScene } from '#root/images/cards.js'
import type { Api } from 'grammy'
import { startAlerts } from '#root/alerts/engine.js'
import { alertEditData, alertMuteData } from '#root/bot/callback-data/alerts.js'
import { checkTokenData } from '#root/bot/callback-data/check.js'
import { walletData } from '#root/bot/callback-data/wallet.js'
import { watchHeading } from '#root/bot/handlers/alerts.js'
import { ago, escape, percent, quantity, shortAddress, usd } from '#root/bot/helpers/format.js'
import { accountLink, chartLink, txLink } from '#root/bot/helpers/links.js'
import { notify } from '#root/bot/helpers/notify.js'
import { researchButton } from '#root/bot/keyboards/research.js'
import { alertPicture } from '#root/images/cards.js'
import { tryImage } from '#root/images/render.js'
import { NETWORKS } from '#root/market/token-safety.js'
import { quoteName } from '#root/wallet/trades.js'
import { InlineKeyboard } from 'grammy'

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

// What the 🔬 button asks Sandworm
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
    keyboard.text('🛡 Check', checkTokenData.pack({ network: watch.network, address: watch.address }))
    if (watch.pool)
      keyboard.url('📈 Chart', chartLink(watch.network, watch.pool))
  }
  if (event.rule === 'sell' && watch.network === 'solana')
    keyboard.text('👛 Seller', walletData.pack({ address: event.seller, fresh: false }))
  if (event.rule === 'trade') {
    const bought = event.trades.find(trade => trade.side === 'buy' && trade.symbol !== 'SOL')
    if (bought)
      keyboard.text(`🛡 ${bought.symbol}`, checkTokenData.pack({ network: 'solana', address: bought.mint }))
    keyboard.text('👛 Wallet', walletData.pack({ address: watch.address, fresh: false }))
  }
  if (event.rule === 'sell' || event.rule === 'trade')
    keyboard.url('🔎 Transaction', txLink(watch.network, event.tx))
  keyboard.row().text(watch.kind === 'token' ? '🔬 Why?' : '🔬 Research it', researchButton(eventQuestion(watch, event), true))
  return keyboard.row()
    .text('🔕 1h', alertMuteData.pack({ watch: watch.id, hours: 1 }))
    .text('🔕 24h', alertMuteData.pack({ watch: watch.id, hours: 24 }))
    .text('⚙️ Change', alertEditData.pack({ watch: watch.id }))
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
    const lines = [watch.kind === 'token' ? `🔔 ${watchHeading(watch)}` : '', ...eventText(watch, event)].filter(Boolean)
    const picture = await tryImage(() => alertPicture(eventScene(watch, event)))
    await notify(api, watch.telegramId, lines.join('\n'), { reply_markup: eventKeyboard(watch, event) }, picture)
  })
}
