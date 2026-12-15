// One picture per kind of message. Each shows the few numbers that matter; the caption carries the detail.
import type { WalletReport } from '#root/wallet/report.js'
import { percent, quantity, shortAddress, signed, usd } from '#root/bot/helpers/format.js'
import { bars, DIM, fit, frame, H, header, line, logo, PAD, pills, rowBars, SOFT, text, W, wrap } from '#root/images/brand.js'
import { NETWORKS } from '#root/market/token-safety.js'

const price = (value: number | null) => (value === null ? 'n/a' : `$${quantity(value)}`)
const money = (value: number | null) => (value === null ? 'n/a' : usd(value))

export function welcomePicture() {
  return frame(`
    ${logo(W / 2 - 60, 150, 120)}
    ${text(W / 2, 370, 'Sandworm', { size: 104, weight: 800, anchor: 'middle' })}
    ${text(W / 2, 438, 'Onchain research, faster, in Telegram', { size: 38, fill: SOFT, anchor: 'middle' })}
    ${pills(W / 2 - 408, H - 140, ['Token checks', 'Wallets', 'Alerts', 'Notebooks', 'Research'], 24)}`, 'welcome')
}

interface TokenFacts { symbol: string, name: string, network: string, score: number | null, verdict: string, price: number | null, liquidity: number | null, volume: number | null }

export function tokenPicture(token: TokenFacts) {
  const stat = (x: number, label: string, value: string) =>
    `${text(x, H - 150, label, { size: 26, fill: DIM })}${text(x, H - 104, fit(value, 250, 34, 'mono'), { size: 34, weight: 600, font: 'mono' })}`
  return frame(`
    ${header('Token check', NETWORKS[token.network])}
    ${text(PAD, 280, fit(token.symbol, 560, 112), { size: 112, weight: 800 })}
    ${text(PAD, 336, fit(token.name, 560, 36), { size: 36, fill: SOFT })}
    ${text(W - PAD, 250, token.score === null ? '?' : String(token.score), { size: 150, weight: 600, font: 'mono', fill: 'url(#rainbow)', anchor: 'end' })}
    ${text(W - PAD, 300, 'out of 100', { size: 28, fill: DIM, anchor: 'end' })}
    ${text(W - PAD, 356, token.verdict, { size: 40, weight: 600, anchor: 'end' })}
    ${bars(W - PAD - 300, H - 92, 10, Math.round((token.score ?? 0) / 10), { width: 22, gap: 8, low: 24, high: 150 })}
    ${stat(PAD, 'Price', price(token.price))}
    ${stat(PAD + 290, 'Liquidity', money(token.liquidity))}
    ${stat(PAD + 510, '24h volume', money(token.volume))}`)
}

export function walletPicture(report: WalletReport) {
  const top = report.holdings.slice(0, 5)
  const most = top[0]?.value || 1
  const rowY = (index: number) => 180 + index * 64
  const rows = top.map((holding, index) =>
    `${text(640, rowY(index) + 30, fit(holding.symbol, 140, 32), { size: 32, weight: 600 })}${
      text(W - PAD, rowY(index) + 30, usd(holding.value), { size: 30, font: 'mono', fill: SOFT, anchor: 'end' })}`).join('')
    + rowBars(790, 200, top.map((holding, index) => ({ y: rowY(index) + 6, share: holding.value / most })))
  const outcome = [
    report.buys.count ? `${report.buys.up} of ${report.buys.count} buys up` : '',
    report.sells.count ? `${report.sells.count} sells` : '',
    report.realized ? `Realized ${report.realized.usd >= 0 ? '+' : '−'}${usd(Math.abs(report.realized.usd))}` : '',
  ].filter(Boolean)
  return frame(`
    ${header('Wallet', 'Solana')}
    ${text(PAD, 230, shortAddress(report.address), { size: 44, font: 'mono', fill: SOFT })}
    ${text(PAD, 360, usd(report.total), { size: 112, weight: 600, font: 'mono' })}
    ${text(PAD, 410, `across ${report.holdings.length} tokens`, { size: 30, fill: DIM })}
    ${rows}
    ${outcome.length ? pills(PAD, H - 140, outcome, 26) : ''}`)
}

interface Listed { symbol: string, change: number, volume: number, hoursOld: number }

export function listPicture(kind: 'trending' | 'new', tokens: Listed[]) {
  const most = Math.max(...tokens.map(token => token.volume), 1)
  const rowY = (index: number) => 200 + index * 82
  const rows = tokens.map((token, index) => {
    const y = rowY(index)
    const detail = kind === 'new' ? `${token.hoursOld}h old` : signed(token.change / 100)
    return `${text(PAD, y + 40, String(index + 1), { size: 34, font: 'mono', fill: DIM })}
      ${text(PAD + 60, y + 40, fit(token.symbol, 300, 44), { size: 44, weight: 800 })}
      ${text(PAD + 540, y + 40, detail, { size: 36, font: 'mono', anchor: 'end' })}
      ${text(W - PAD, y + 40, usd(token.volume), { size: 30, font: 'mono', fill: SOFT, anchor: 'end' })}`
  }).join('') + rowBars(PAD + 590, 260, tokens.map((token, index) => ({ y: rowY(index) + 14, share: token.volume / most })), 30)
  return frame(`
    ${header(kind === 'new' ? 'Launched today' : 'Trending now', 'Solana')}
    ${text(PAD + 590, 182, '24h volume', { size: 24, fill: DIM })}
    ${rows}`)
}

export type AlertScene =
  | { kind: 'move', label: string, network: string, change: number, what: 'price' | 'liquidity', history: number[], now: string }
  | { kind: 'trade', label: string, network: string, headline: string, detail: string, tags: string[] }

export function alertPicture(alert: AlertScene) {
  if (alert.kind === 'move') {
    const figure = `${alert.change < 0 ? '−' : '+'}${percent(alert.change)}`
    return frame(`
      ${header(alert.what === 'price' ? 'Price alert' : 'Liquidity alert', NETWORKS[alert.network])}
      ${text(PAD, 260, fit(alert.label, 520, 96), { size: 96, weight: 800 })}
      ${text(W - PAD, 250, figure, { size: 112, weight: 600, font: 'mono', fill: 'url(#rainbow)', anchor: 'end' })}
      ${text(W - PAD, 296, alert.what === 'price' ? 'in the last hour' : 'of liquidity, last hour', { size: 28, fill: DIM, anchor: 'end' })}
      ${alert.history.length > 1 ? line(alert.history, { x: PAD + 20, y: 360, width: W - 2 * PAD - 60, height: 170 }) : ''}
      ${text(PAD, H - 80, 'an hour ago', { size: 24, fill: DIM })}
      ${text(W - PAD - 40, H - 80, alert.now, { size: 24, fill: SOFT, anchor: 'end' })}`)
  }
  return frame(`
    ${header('Alert', NETWORKS[alert.network])}
    ${text(PAD, 300, fit(alert.headline, W - 2 * PAD, 96), { size: 96, weight: 800 })}
    ${text(PAD, 370, fit(alert.detail, W - 2 * PAD, 40), { size: 40, fill: SOFT })}
    ${alert.tags.length ? pills(PAD, 430, alert.tags, 28) : ''}
    ${bars(W - PAD - 340, H - 70, 9, 9, { width: 28, gap: 10, low: 20, high: 110 })}`)
}

export function reportPicture(title: string, status: string, when: string) {
  return frame(`
    ${header('Notebook report')}
    ${wrap(title, W - 2 * PAD, 64, 3).map((each, index) => text(PAD, 250 + index * 78, each, { size: 64, weight: 800 })).join('')}
    ${pills(PAD, H - 150, [status, when], 28)}
    ${bars(W - PAD - 300, H - 70, 8, 8, { width: 28, gap: 10, low: 24, high: 150 })}`)
}
